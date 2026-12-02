from __future__ import annotations

from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from uuid import uuid4

from app.api.schemas.recommendations import RecommendationRequest
from app.core.catalog import OPTIONS_VERSION, RULE_VERSION, THEME_MAPPING_VERSION
from app.core.taxonomy import CATEGORIES, classify_etf
from app.providers.krx_client import KRXClient, KRXProviderError, classification_version
from app.repositories.recommendation_repository import RecommendationRepository
from app.services.metrics_service import calculate_metrics
from app.services.performance import cumulative_returns, subtract_months
from app.services.ranking_service import rank_metrics, sort_codes

METRIC_LABELS = {
    "return": ("최근 12개월 가격수익률", "%"),
    "volatility": ("연환산 변동성", "%"),
    "max_drawdown": ("최대 낙폭", "%"),
    "average_traded_value": ("20거래일 평균 거래대금", "원"),
    "net_assets": ("순자산총액", "원"),
    "nav_gap": ("NAV 괴리율", "%"),
}

class RecommendationService:
    def __init__(self, krx_client=None, repository=None):
        self.krx_client = krx_client or KRXClient()
        self.repository = repository or RecommendationRepository()

    def latest_snapshot(self):
        # Today's incomplete market session is not used.
        yesterday = datetime.now(timezone(timedelta(hours=9))).date() - timedelta(days=1)
        for offset in range(14):
            day = yesterday - timedelta(days=offset)
            if day.weekday() >= 5:
                continue
            try:
                records, collected_at, _ = self.krx_client.fetch_history(day, day)
                return records, collected_at
            except KRXProviderError as exc:
                if exc.code != "KRX_DATA_UNAVAILABLE":
                    raise
        raise KRXProviderError("KRX_DATA_UNAVAILABLE", "최근 거래일의 ETF 자료를 찾지 못했습니다.", True)

    def universe(self):
        records, collected_at = self.latest_snapshot()
        # A security is counted once per category even when both its name and index match.
        counts = Counter()
        for record in records:
            counts.update({item["category_id"] for item in classify_etf(record.official_name, record.index_name)})
        return {"total": len({r.etf_code for r in records}), "as_of_date": max(r.base_date for r in records).isoformat(),
                "collected_at": collected_at.isoformat(), "category_counts": dict(counts),
                "classification_note": "KRX 전체 ETF의 상품명·기초지수 기반 다중 분류. 공식 편입종목 분류와 다릅니다."}

    def recommend(self, request: RecommendationRequest):
        snapshot, _ = self.latest_snapshot()
        as_of = max(r.base_date for r in snapshot)
        # Padding supplies the business day on/before a 12-month calendar anchor.
        start_date = subtract_months(as_of, 12) - timedelta(days=14)
        records, collected_at, missing = self.krx_client.fetch_history(start_date, as_of)
        grouped = defaultdict(list)
        for record in records:
            grouped[record.etf_code].append(record)
        market_dates = sorted({r.base_date for r in records})
        selected = set(request.theme_ids)
        current_codes = {r.etf_code for r in snapshot}
        eligible, latest_by_code, evidence_by_code, categories_by_code, filters_by_code = {}, {}, {}, {}, {}
        excluded = Counter()
        matched_count = 0
        required = subtract_months(as_of, 12)
        expected_start = next((d for d in reversed(market_dates) if d <= required), None)
        for code, history in grouped.items():
            if code not in current_codes:
                continue
            history.sort(key=lambda r: r.base_date)
            latest = history[-1]
            if latest.base_date != as_of:
                excluded["최신 기준일 가격 없음"] += 1
                continue
            evidence = classify_etf(latest.official_name, latest.index_name)
            ids = {item["category_id"] for item in evidence}
            if selected and not selected.intersection(ids):
                continue
            matched_count += 1
            metrics = calculate_metrics(history, "1y", expected_start, market_dates)
            if metrics is None:
                excluded["12개월 비교 지표 또는 필수 KRX 자료 부족"] += 1
                continue
            eligible[code] = metrics
            latest_by_code[code] = latest
            categories_by_code[code] = [c["label"] for c in CATEGORIES if c["id"] in ids]
            evidence_by_code[code] = [{key: value for key, value in e.items() if key != "category_id"} for e in evidence if not selected or e["category_id"] in selected]
            filters_by_code[code] = [
                {"id": "same_as_of", "label": "동일 기준일", "passed": True, "reason": as_of.isoformat()},
                {"id": "theme_match", "label": "선택 분류 일치", "passed": True, "reason": "복수 선택 분류 중 하나 이상 일치" if selected else "전체 ETF에서 비교"},
                {"id": "required_metrics", "label": "비교 지표 확보", "passed": True, "reason": "공통 12개월 관측 기준과 필수 지표 확인"},
            ]
        scores = rank_metrics(eligible, request.risk_profile_id) if eligible else {}
        ordered = sort_codes(list(eligible), eligible, scores)[:5]
        candidates = []
        for rank, code in enumerate(ordered, 1):
            metrics, latest = eligible[code], latest_by_code[code]
            outputs = []
            for metric_id, value in metrics.as_score_values().items():
                label, unit = METRIC_LABELS[metric_id]
                observation_start = metrics.liquidity_observation_start if metric_id == "average_traded_value" else metrics.observation_start if metric_id in {"return", "volatility", "max_drawdown"} else as_of
                outputs.append({"id": metric_id, "label": label, "value": round(value, 4), "unit": unit,
                                "observation_start": observation_start.isoformat(), "observation_end": as_of.isoformat()})
            candidates.append({"rank": rank, "etf_code": code, "official_name": latest.official_name,
                "index_name": latest.index_name, "score": round(scores[code], 4), "metrics": outputs,
                "theme_evidence": evidence_by_code[code], "filter_results": filters_by_code[code],
                "categories": categories_by_code[code], "latest_price": latest.close,
                "cumulative_returns": cumulative_returns(grouped[code], as_of, market_dates)})
        status = "COMPLETED" if candidates else "NO_THEME_MATCH" if not matched_count else "NO_ELIGIBLE_CANDIDATES"
        message = "선택한 분류의 ETF를 같은 기준으로 비교했습니다." if candidates else "선택 분류와 공통 비교 지표를 충족하는 ETF가 없습니다. 다른 분류를 선택해 주세요."
        result = {"result_id": str(uuid4()), "status": status, "candidate_count": len(candidates),
            "as_of_date": as_of.isoformat(), "collected_at": collected_at.isoformat(), "source": "KRX", "data_mode": "LIVE_API",
            "options_version": OPTIONS_VERSION, "rule_version": RULE_VERSION, "theme_mapping_version": THEME_MAPPING_VERSION,
            "classification_map_version": classification_version(), "observation_period": "1y", "request_summary": request.model_dump(),
            "message": message, "excluded_count": sum(excluded.values()),
            "excluded_reasons": [f"{reason}: {count}개" for reason, count in sorted(excluded.items())],
            "data_quality": {"missing_close_observation_count": sum(missing.values()), "affected_etf_count": len(missing),
                             "universe_count": len(current_codes), "category_matched_count": matched_count, "eligible_count": len(eligible),
                             "return_basis": "종가 기준 누적 가격수익률. 분배금 재투자·세금·수수료·분할 조정 미포함."},
            "candidates": candidates}
        self.repository.save(result)
        return result
