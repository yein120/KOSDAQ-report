from __future__ import annotations

import json
import time
from threading import Lock
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from app.core.config import opendart_api_key
from app.providers.opendart_client import opendart_client

API = "https://opendart.fss.or.kr/api/fnlttSinglAcntAll.json"
CACHE_SECONDS = 24 * 60 * 60
FIELDS = {
    "자산총계": ("자산총계", "ifrs-full_Assets"),
    "부채총계": ("부채총계", "ifrs-full_Liabilities"),
    "자본총계": ("자본총계", "ifrs-full_Equity"),
    "매출액": ("매출액", "ifrs-full_Revenue"),
    "영업이익": ("영업이익", "dart_OperatingIncomeLoss"),
    "당기순이익": ("당기순이익", "ifrs-full_ProfitLoss"),
    "영업활동현금흐름": ("영업활동현금흐름", "ifrs-full_CashFlowsFromUsedInOperatingActivities"),
}


class OpenDARTFinancialService:
    def __init__(self):
        self._lock = Lock()
        self._cache = {}

    def get(self, stock_code: str) -> dict:
        code = str(stock_code or "").strip()
        corp_code, identity_status = opendart_client.lookup_stock_code(code)
        if identity_status != "matched":
            return {"status": identity_status, "stock_code": code, "corp_code": None, "grade": "판정 보류", "metrics": []}
        cache_key = corp_code
        with self._lock:
            cached = self._cache.get(cache_key)
            if cached and time.monotonic() - cached[0] < CACHE_SECONDS:
                return cached[1]
        key = opendart_api_key()
        if not key:
            return {"status": "not_configured", "stock_code": code, "corp_code": corp_code, "grade": "판정 보류", "metrics": []}
        params = urlencode({"crtfc_key": key, "corp_code": corp_code, "bsns_year": "2025", "reprt_code": "11011", "fs_div": "CFS"})
        try:
            request = Request(f"{API}?{params}", headers={"User-Agent": "KOSDAQ-Lens/1.0"})
            with urlopen(request, timeout=12) as response:
                payload = json.loads(response.read(2_000_000))
        except (HTTPError, URLError, TimeoutError, OSError, ValueError):
            return {"status": "temporarily_unavailable", "stock_code": code, "corp_code": corp_code, "grade": "판정 보류", "metrics": []}
        if payload.get("status") != "000":
            status = "no_data" if payload.get("status") == "013" else "provider_error"
            return {"status": status, "stock_code": code, "corp_code": corp_code, "grade": "판정 보류", "metrics": []}
        rows = payload.get("list", [])
        metrics = []
        aliases = {
            "당기순이익": ("당기순이익", "당기순손익", "지배기업의 소유주에게 귀속되는 당기순이익"),
            "영업활동현금흐름": ("영업활동으로 인한 현금흐름", "영업활동 현금흐름", "영업활동으로부터의 현금흐름"),
        }
        for label, ids in FIELDS.items():
            row = next((item for item in rows if item.get("account_id") in ids or item.get("account_nm") == label), None)
            if row is None and label in aliases:
                row = next((item for item in rows if any(alias in str(item.get("account_nm", "")) for alias in aliases[label])), None)
            raw = str(row.get("thstrm_amount", "")).replace(",", "") if row else ""
            try:
                value = float(raw)
            except ValueError:
                value = None
            metrics.append({"id": label, "label": label, "value": value, "unit": "원", "account_id": row.get("account_id") if row else None})
        values = {item["id"]: item["value"] for item in metrics}
        required = ("자산총계", "부채총계", "영업이익", "당기순이익", "영업활동현금흐름")
        complete = values["자산총계"] is not None and values["자산총계"] > 0 and all(values[name] is not None for name in required)
        score = None
        grade = "판정 보류"
        debt_ratio = None
        if complete:
            debt_ratio = values["부채총계"] / values["자산총계"] * 100
            score = (0 if debt_ratio < 50 else 15 if debt_ratio < 70 else 30 if debt_ratio < 85 else 40)
            score += (20 if values["영업이익"] < 0 else 0) + (15 if values["당기순이익"] < 0 else 0) + (25 if values["영업활동현금흐름"] < 0 else 0)
            grade = "위험" if score >= 50 else "보통" if score >= 25 else "안정"
            metrics.append({"id": "debt_asset_pct", "label": "부채비율(부채/자산)", "value": debt_ratio, "unit": "%", "account_id": None})
        result = {"status": "available" if complete else "insufficient_data", "stock_code": code, "corp_code": corp_code,
            "grade": grade, "score": score, "score_min": 0, "score_max": 100, "formula_version": "provisional-v0.1",
            "fiscal_year": "2025", "report_code": "11011", "statement_type": "CFS", "as_of": "2025-12-31",
            "observed_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "completeness": sum(values[name] is not None for name in required) / len(required), "metrics": metrics,
            "grade_basis": "임시 기준 v0.1: 부채/자산 50% 미만 0점, 50~70% 15점, 70~85% 30점, 85% 이상 40점. 영업적자 +20, 순손실 +15, 영업현금흐름 음수 +25. 0~24 안정, 25~49 보통, 50~100 위험. 전문가 검증 전 참고용."}
        with self._lock:
            self._cache[cache_key] = (time.monotonic(), result)
        return result


opendart_financial_service = OpenDARTFinancialService()

