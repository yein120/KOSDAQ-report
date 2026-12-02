from __future__ import annotations

import statistics
import time
import re
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Any

from app.core.config import krx_field, krx_market_cache_seconds, krx_request_delay_seconds
from app.providers.krx_client import KRXProviderError
from app.providers.kind_industry_client import KINDIndustryClient
from app.providers.kosdaq_client import KOSDAQClient


INDUSTRIES = [
    {"id": "technology", "label": "IT·반도체", "terms": ("반도체", "전자", "정보기술", "소프트웨어", "인터넷", "통신", "IT", "컴퓨터")},
    {"id": "bio_health", "label": "바이오·헬스케어", "terms": ("제약", "바이오", "의료", "헬스", "의약", "병원")},
    {"id": "finance", "label": "금융", "terms": ("금융", "은행", "보험", "증권", "캐피탈")},
    {"id": "manufacturing", "label": "기계·제조·운송", "terms": ("기계", "자동차", "운송", "조선", "장비", "제조", "항공", "부품")},
    {"id": "materials", "label": "소재·화학", "terms": ("화학", "소재", "철강", "금속", "고무", "섬유", "비금속")},
    {"id": "consumer", "label": "소비재·유통", "terms": ("유통", "식품", "음식료", "화장품", "생활", "소비", "섬유의복")},
    {"id": "media", "label": "콘텐츠·미디어", "terms": ("콘텐츠", "방송", "엔터", "미디어", "게임", "출판", "오락")},
    {"id": "energy", "label": "에너지·환경", "terms": ("에너지", "전력", "환경", "전기", "가스", "신재생")},
    {"id": "construction", "label": "건설·부동산", "terms": ("건설", "건축", "부동산", "리츠", "토목")},
    {"id": "services", "label": "교육·전문서비스", "terms": ("교육", "서비스", "전문", "사업지원", "연구")},
    {"id": "other", "label": "기타·분류 확인", "terms": ()},
]
INDUSTRY_LABELS = {item["id"]: item["label"] for item in INDUSTRIES}
INDUSTRY_RULES = (
    ("finance", ("금융", "은행", "보험", "증권", "투자", "지주", "스팩")),
    ("bio_health", ("의약", "의료", "제약", "바이오", "생명과학", "병원")),
    ("media", ("영화", "방송프로그램", "텔레비전 방송", "게임", "음악", "오락", "영상물", "출판", "광고", "기록매체", "인쇄")),
    ("technology", ("반도체", "전자", "소프트웨어", "정보서비스", "정보통신", "통신", "컴퓨터", "디지털", "데이터", "광학")),
    ("energy", ("전력", "발전", "전기", "가스", "에너지", "폐기", "환경", "재활용", "원료 재생", "하수", "수도")),
    ("construction", ("건설", "건축", "부동산", "토목", "공사업")),
    ("consumer", ("식품", "식료", "음료", "담배", "화장품", "의복", "가구", "도매", "소매", "유통", "숙박", "음식점", "작물 재배", "도축", "육류 가공", "수산물 가공", "과실, 채소 가공", "상품 중개")),
    ("materials", ("화학", "금속", "철강", "고무", "플라스틱", "비금속", "종이", "목재", "펄프", "유리", "시멘트", "섬유")),
    ("manufacturing", ("기계", "장비", "자동차", "항공", "선박", "운송", "정밀", "제조")),
    ("services", ("교육", "연구개발", "서비스", "전문", "임대", "사업지원", "학원", "시장조사", "수리업")),
)

PROFILES = {
    "stable": {
        "id": "stable", "label": "안정형", "focus": "가격 안정성 중심",
        "summary": "변동성과 최대 낙폭을 가장 크게 보고 거래대금도 확인합니다.",
        "weights": {"volatility_20d_pct": 0.30, "max_drawdown_20d_pct": 0.30,
                    "average_traded_value_20d": 0.20, "up_volume_share_pct": 0.10, "return_20d_pct": 0.10},
    },
    "balanced": {
        "id": "balanced", "label": "균형형", "focus": "안정성·수익 균형",
        "summary": "낙폭과 변동성을 관리하면서 수익률과 거래량 흐름을 함께 봅니다.",
        "weights": {"volatility_20d_pct": 0.20, "max_drawdown_20d_pct": 0.20,
                    "return_20d_pct": 0.20, "average_traded_value_20d": 0.15,
                    "up_volume_share_pct": 0.15, "positive_day_ratio_pct": 0.10},
    },
    "growth": {
        "id": "growth", "label": "성장형", "focus": "수익·거래량 흐름 중심",
        "summary": "최근 수익률과 상승일 거래량 비중을 크게 반영합니다.",
        "weights": {"return_20d_pct": 0.30, "up_volume_share_pct": 0.20,
                    "positive_day_ratio_pct": 0.20, "average_traded_value_20d": 0.15,
                    "volatility_20d_pct": 0.10, "max_drawdown_20d_pct": 0.05},
    },
    "return": {
        "id": "return", "label": "적극형", "focus": "최근 수익·거래량 우선",
        "summary": "최근 수익률에 가장 큰 비중을 두고 가격 변동 위험은 낮은 비중으로 봅니다.",
        "weights": {"return_20d_pct": 0.40, "up_volume_share_pct": 0.25,
                    "positive_day_ratio_pct": 0.15, "average_traded_value_20d": 0.10,
                    "volatility_20d_pct": 0.05, "max_drawdown_20d_pct": 0.05},
    },
}
METRIC_LABELS = {
    "return_20d_pct": ("최근 20거래일 수익률", "%", "higher"),
    "volatility_20d_pct": ("최근 20거래일 변동성", "%", "lower"),
    "max_drawdown_20d_pct": ("최근 20거래일 최대 낙폭", "%", "lower"),
    "up_volume_share_pct": ("상승일 거래량 비중", "%", "higher"),
    "positive_day_ratio_pct": ("상승일 비율", "%", "higher"),
    "average_traded_value_20d": ("20거래일 평균 거래대금", "원", "higher"),
}


def _number(value: Any) -> float | None:
    raw = str(value or "").strip().replace(",", "").replace("%", "")
    if not raw or raw in {"-", "--", "N/A"}:
        return None
    try:
        return float(raw)
    except ValueError:
        return None


def _industry_name(row: dict[str, Any]) -> str | None:
    configured = krx_field("INDUSTRY", "IDX_IND_NM")
    for key in (configured, "IDX_IND_NM", "INDUSTRY_NM", "IND_NM", "업종명"):
        value = str(row.get(key, "")).strip()
        if value and value not in {"-", "기타", "기타서비스"}:
            return value
    return None


def _industry_group(name: str | None) -> str:
    if not name:
        return "other"
    for group_id, terms in INDUSTRY_RULES:
        if any(term in name for term in terms):
            return group_id
    return "other"


def _index_record(rows: list[dict[str, Any]]) -> dict[str, Any] | None:
    def norm(value: Any) -> str:
        return "".join(str(value or "").upper().split()).replace(" ", "")
    exact = next((row for row in rows if norm(row.get("IDX_NM")) in {"코스닥", "코스닥종합", "코스닥종합지수", "KOSDAQ"}), None)
    if exact:
        return exact
    return next((row for row in rows if "코스닥" in norm(row.get("IDX_NM")) and not any(x in norm(row.get("IDX_NM")) for x in ("150", "IT", "업종"))), None)


def _date_from_row(row: dict[str, Any], fallback: date) -> date:
    raw = str(row.get(krx_field("DATE", "BAS_DD"), "")).strip()
    try:
        return datetime.strptime(raw, "%Y%m%d").date() if len(raw) == 8 else date.fromisoformat(raw)
    except ValueError:
        return fallback


class KOSDAQService:
    def __init__(self, client: KOSDAQClient | None = None):
        self.client = client or KOSDAQClient()
        self.kind_client = KINDIndustryClient()
        self._bundle: tuple[float, dict[str, Any]] | None = None
        self._index_history: dict[str, dict[str, Any]] = {}
        self._stock_history: dict[str, list[dict[str, Any]]] = {}

    def catalog(self) -> dict[str, Any]:
        return {
            "version": "kosdaq-v1.0",
            "industries": [{"id": item["id"], "label": item["label"]} for item in INDUSTRIES],
            "profiles": [{**{key: profile[key] for key in ("id", "label", "focus", "summary")},
                          "weights": {METRIC_LABELS[name][0]: round(weight * 100) for name, weight in profile["weights"].items()}}
                         for profile in PROFILES.values()],
            "volume_measure": "상승일 거래량 비중은 최근 20거래일의 상승일·하락일 거래량으로 계산합니다. 실제 매수·매도 비율과 외국인·기관 순매수는 점수에 포함하지 않습니다.",
        }

    def _bundle_for_latest(self) -> dict[str, Any]:
        now = time.monotonic()
        if self._bundle and now - self._bundle[0] < krx_market_cache_seconds():
            return self._bundle[1]
        seoul_today = datetime.now(timezone(timedelta(hours=9))).date()
        for offset in range(0, 16):
            day = seoul_today - timedelta(days=offset)
            if day.weekday() >= 5:
                continue
            daily_rows = self.client.fetch("daily", day)
            if not daily_rows:
                if krx_request_delay_seconds() > 0:
                    time.sleep(krx_request_delay_seconds())
                continue
            try:
                index = _index_record(self.client.fetch("index", day)) or {}
            except KRXProviderError:
                index = {}
            try:
                master_rows = self.client.fetch("stocks", day)
            except KRXProviderError:
                master_rows = []
            bundle = self._make_bundle(day, index, daily_rows, master_rows)
            self._bundle = (time.monotonic(), bundle)
            return bundle
        raise KRXProviderError("KRX_DATA_UNAVAILABLE", "최근 코스닥 지수와 종목 자료를 찾지 못했습니다.", True)

    def _make_bundle(self, day: date, index: dict[str, Any], daily_rows: list[dict[str, Any]], master_rows: list[dict[str, Any]]) -> dict[str, Any]:
        kind_records, industry_source, industry_retrieved_date = self.kind_client.load()
        kind_by_name = {record["name"]: record for record in kind_records.values()}
        code_field = krx_field("CODE", "ISU_CD")
        name_field = krx_field("NAME", "ISU_NM")
        close_field = krx_field("CLOSE", "TDD_CLSPRC")
        change_field = krx_field("CHANGE_RATE", "FLUC_RT")
        volume_field = krx_field("VOLUME", "ACC_TRDVOL")
        value_field = krx_field("TRADED_VALUE", "ACC_TRDVAL")
        market_cap_field = krx_field("MARKET_CAP", "MKTCAP")
        master: dict[str, dict[str, Any]] = {}
        for row in master_rows:
            code = str(row.get("ISU_SRT_CD") or row.get(code_field, "")).strip()
            name = str(row.get(name_field, "")).strip()
            if code and name:
                raw_industry = kind_records.get(code, {}).get("industry") or _industry_name(row)
                group = _industry_group(raw_industry)
                master[code] = {"name": name, "raw_industry": raw_industry, "industry_group": group,
                                "industry_label": INDUSTRY_LABELS[group]}
        stocks: list[dict[str, Any]] = []
        advancing = unchanged = declining = 0
        total_volume = total_value = 0.0
        for row in daily_rows:
            code = str(row.get(code_field, "")).strip()
            name = str(row.get(name_field, "")).strip() or master.get(code, {}).get("name", "")
            close = _number(row.get(close_field))
            rate = _number(row.get(change_field))
            volume = _number(row.get(volume_field)) or 0.0
            value = _number(row.get(value_field)) or 0.0
            if not code or not name or close is None or close <= 0:
                continue
            category = master.get(code, {"industry_group": "other", "industry_label": INDUSTRY_LABELS["other"], "raw_industry": None})
            kind_record = kind_records.get(code)
            if kind_record is None and name:
                common_name = re.sub(r"(?:\d+)?우(?:[A-Z])?$", "", name)
                if common_name != name:
                    kind_record = kind_by_name.get(common_name)
            if category["raw_industry"] is None and kind_record:
                raw_industry = kind_record["industry"]
                group = _industry_group(raw_industry)
                category = {"industry_group": group, "industry_label": INDUSTRY_LABELS[group], "raw_industry": raw_industry}
            if rate is None:
                previous = _number(row.get(krx_field("PREVIOUS_CHANGE", "CMPPREVDD_PRC")))
                rate = (previous / (close - previous) * 100) if previous is not None and close > previous else 0.0
            if rate > 0:
                advancing += 1
            elif rate < 0:
                declining += 1
            else:
                unchanged += 1
            total_volume += volume
            total_value += value
            stocks.append({
                "code": code, "name": name, "close": close, "change_rate": rate, "volume": volume,
                "traded_value": value, "market_cap": _number(row.get(market_cap_field)),
                "industry_group": category["industry_group"], "industry_label": category["industry_label"],
                "industry_name": category["raw_industry"],
            })
        stocks.sort(key=lambda item: (item["industry_label"], item["name"], item["code"]))
        index_item = {
            "name": str(index.get("IDX_NM", "코스닥")), "as_of_date": day.isoformat(),
            "close": _number(index.get("CLSPRC_IDX")), "change": _number(index.get("CMPPREVDD_IDX")),
            "change_rate": _number(index.get("FLUC_RT")), "open": _number(index.get("OPNPRC_IDX")),
            "high": _number(index.get("HGPRC_IDX")), "low": _number(index.get("LWPRC_IDX")),
            "volume": _number(index.get("ACC_TRDVOL")), "traded_value": _number(index.get("ACC_TRDVAL")),
            "market_cap": _number(index.get("MKTCAP")),
        }
        return {"as_of_date": day.isoformat(), "index": index_item, "stocks": stocks,
                "market": {"advancing": advancing, "unchanged": unchanged, "declining": declining,
                           "total_volume": total_volume, "total_traded_value": total_value,
                           "investor_flow_status": "not_connected",
                           "investor_flow_note": "외국인·기관·개인별 순매수 자료는 KRX 별도 투자자별 거래 통계의 자동 이용 승인 확인 후 연결합니다."},
                "industry_data_status": "available" if any(stock["industry_name"] for stock in stocks) else "unavailable",
                "industry_source": industry_source,
                "industry_retrieved_date": industry_retrieved_date,
                "classified_count": sum(stock["industry_group"] != "other" for stock in stocks),
                "unclassified_count": sum(stock["industry_group"] == "other" for stock in stocks),
                "collected_at": datetime.now(timezone.utc).isoformat()}

    def overview(self) -> dict[str, Any]:
        bundle = self._bundle_for_latest()
        if bundle["index"]["close"] is None:
            raise KRXProviderError("KRX_INDEX_DATA_UNAVAILABLE", "코스닥 지수 API 자료를 받지 못했습니다. 해당 서비스 승인 상태를 확인해 주세요.")
        end = date.fromisoformat(bundle["as_of_date"])
        chart: list[dict[str, Any]] = []
        for offset in range(1, 56):
            day = end - timedelta(days=offset)
            if day.weekday() >= 5:
                continue
            rows = self.client.fetch("index", day)
            record = _index_record(rows)
            if record:
                point_date = _date_from_row(record, day)
                value = _number(record.get("CLSPRC_IDX"))
                if value is not None:
                    chart.append({"date": point_date.isoformat(), "value": value})
                    self._index_history[point_date.isoformat()] = {"date": point_date.isoformat(), "value": value}
                    if len(chart) >= 30:
                        break
            if krx_request_delay_seconds() > 0:
                time.sleep(krx_request_delay_seconds())
        chart.append({"date": bundle["index"]["as_of_date"], "value": bundle["index"]["close"]})
        chart.sort(key=lambda item: item["date"])
        return {"index": bundle["index"], "chart": chart, "market": bundle["market"],
                "as_of_date": bundle["as_of_date"], "source": "KRX", "frequency": "daily_close",
                "chart_note": "KRX 일별 종가를 연결한 차트입니다. 장중 실시간 차트가 아닙니다.",
                "recent_range": {"low": min((p["value"] for p in chart), default=None),
                                 "high": max((p["value"] for p in chart), default=None), "sessions": len(chart)}}

    def stocks(self) -> dict[str, Any]:
        bundle = self._bundle_for_latest()
        groups: dict[str, int] = Counter(stock["industry_group"] for stock in bundle["stocks"])
        return {"as_of_date": bundle["as_of_date"], "source": "KRX", "total": len(bundle["stocks"]),
                "industries": [{"id": item["id"], "label": item["label"], "count": groups.get(item["id"], 0)} for item in INDUSTRIES if groups.get(item["id"], 0)],
                "stocks": bundle["stocks"], "industry_data_status": bundle["industry_data_status"],
                "industry_source": bundle["industry_source"], "industry_retrieved_date": bundle["industry_retrieved_date"],
                "classified_count": bundle["classified_count"], "unclassified_count": bundle["unclassified_count"],
                "industry_data_note": "KIND 상장법인 업종을 V1 화면용 대분류에 매핑했습니다. 업종이 없거나 규칙에 맞지 않는 종목은 분류 확인 필요로 표시합니다."}

    def _history(self, end: date, required_days: int = 21) -> dict[str, list[dict[str, Any]]]:
        dates: list[tuple[date, list[dict[str, Any]]]] = []
        for offset in range(0, 60):
            day = end - timedelta(days=offset)
            if day.weekday() >= 5:
                continue
            rows = self.client.fetch("daily", day)
            if rows:
                dates.append((day, rows))
                if len(dates) >= required_days:
                    break
            if offset and krx_request_delay_seconds() > 0:
                time.sleep(krx_request_delay_seconds())
        histories: dict[str, list[dict[str, Any]]] = defaultdict(list)
        code_field = krx_field("CODE", "ISU_CD")
        close_field = krx_field("CLOSE", "TDD_CLSPRC")
        volume_field = krx_field("VOLUME", "ACC_TRDVOL")
        value_field = krx_field("TRADED_VALUE", "ACC_TRDVAL")
        for day, rows in sorted(dates):
            for row in rows:
                code = str(row.get(code_field, "")).strip()
                close = _number(row.get(close_field))
                if code and close and close > 0:
                    histories[code].append({"date": day, "close": close,
                                            "volume": _number(row.get(volume_field)) or 0.0,
                                            "traded_value": _number(row.get(value_field)) or 0.0})
        return histories

    @staticmethod
    def _metrics(history: list[dict[str, Any]]) -> dict[str, float] | None:
        history = sorted(history, key=lambda item: item["date"])[-21:]
        if len(history) < 11:
            return None
        closes = [item["close"] for item in history]
        changes = [(closes[i] / closes[i - 1] - 1) * 100 for i in range(1, len(closes)) if closes[i - 1] > 0]
        if not changes:
            return None
        peak = closes[0]
        drawdowns = []
        up_volume = down_volume = 0.0
        for item, change in zip(history[1:], changes, strict=False):
            peak = max(peak, item["close"])
            drawdowns.append(max(0.0, (peak - item["close"]) / peak * 100))
            if change > 0:
                up_volume += item["volume"]
            elif change < 0:
                down_volume += item["volume"]
        directional_volume = up_volume + down_volume
        values = {
            "return_20d_pct": (closes[-1] / closes[0] - 1) * 100,
            "volatility_20d_pct": statistics.stdev(changes) if len(changes) > 1 else 0.0,
            "max_drawdown_20d_pct": max(drawdowns, default=0.0),
            "up_volume_share_pct": up_volume / directional_volume * 100 if directional_volume else 50.0,
            "positive_day_ratio_pct": sum(change > 0 for change in changes) / len(changes) * 100,
            "average_traded_value_20d": statistics.fmean(item["traded_value"] for item in history[1:]),
        }
        return values

    @staticmethod
    def _percentile(values: dict[str, float], higher_is_better: bool) -> dict[str, float]:
        ordered = sorted(values.items(), key=lambda item: item[1], reverse=higher_is_better)
        if len(ordered) == 1:
            return {ordered[0][0]: 50.0}
        result: dict[str, float] = {}
        index = 0
        while index < len(ordered):
            end = index + 1
            while end < len(ordered) and ordered[end][1] == ordered[index][1]:
                end += 1
            score = 100 * (1 - ((index + end - 1) / 2) / (len(ordered) - 1))
            for item in ordered[index:end]:
                result[item[0]] = score
            index = end
        return result

    def recommend(self, payload: dict[str, Any]) -> dict[str, Any]:
        bundle = self._bundle_for_latest()
        profile_id = payload["profile_id"]
        profile = PROFILES[profile_id]
        selected_industries = set(payload.get("industry_ids", []))
        selected_codes = payload.get("stock_codes", [])  # duplicates are intentionally preserved
        selected_code_set = set(selected_codes)
        by_code = {stock["code"]: stock for stock in bundle["stocks"]}
        if selected_industries or selected_code_set:
            pool = [stock for stock in bundle["stocks"] if stock["industry_group"] in selected_industries or stock["code"] in selected_code_set]
        else:
            pool = bundle["stocks"]
        histories = self._history(date.fromisoformat(bundle["as_of_date"]))
        candidate_metrics: dict[str, dict[str, float]] = {}
        excluded = 0
        for stock in pool:
            metrics = self._metrics(histories.get(stock["code"], []))
            if metrics is None:
                excluded += 1
            else:
                candidate_metrics[stock["code"]] = metrics
        component_scores: dict[str, dict[str, float]] = {}
        for metric_id in profile["weights"]:
            higher = METRIC_LABELS[metric_id][2] == "higher"
            component_scores[metric_id] = self._percentile(
                {code: values[metric_id] for code, values in candidate_metrics.items()}, higher
            ) if candidate_metrics else {}
        ranked: list[dict[str, Any]] = []
        for code, metrics in candidate_metrics.items():
            score = sum(component_scores[metric_id][code] * weight for metric_id, weight in profile["weights"].items())
            stock = by_code[code]
            ranked.append({"code": code, "name": stock["name"], "industry_label": stock["industry_label"],
                           "industry_name": stock["industry_name"], "close": stock["close"],
                           "change_rate": stock["change_rate"], "score": score, "metrics": metrics})
        ranked.sort(key=lambda item: (-item["score"], item["metrics"]["max_drawdown_20d_pct"], item["code"]))
        counts = Counter(selected_codes)
        return {
            "as_of_date": bundle["as_of_date"], "profile": {"id": profile_id, "label": profile["label"]},
            "selected_industries": sorted(selected_industries),
            "selected_stock_occurrences": [{"code": code, "count": count} for code, count in counts.items()],
            "candidate_count": len(ranked), "excluded_insufficient_history": excluded,
            "criteria": {"weights": profile["weights"], "metric_labels": {key: METRIC_LABELS[key][0] for key in profile["weights"]},
                         "volume_measure": self.catalog()["volume_measure"]},
            "message": "선택한 산업·종목 범위에서 최근 20거래일 자료로 상대 순위를 계산했습니다." if ranked else "선택 범위에 최근 20거래일 비교 자료가 충분한 종목이 없습니다.",
            "candidates": [{"rank": index + 1, **item} for index, item in enumerate(ranked[:20])],
        }
