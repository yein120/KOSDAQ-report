from __future__ import annotations

import json
from datetime import date
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from app.core.config import (
    krx_api_key,
    krx_auth_header,
    krx_kosdaq_daily_stock_api_url,
    krx_kosdaq_index_api_url,
    krx_kosdaq_stock_base_api_url,
)
from app.providers.krx_client import KRXProviderError


def _rows(payload: Any, label: str) -> list[dict[str, Any]]:
    if not isinstance(payload, dict):
        raise KRXProviderError("KRX_SCHEMA_UNSUPPORTED", "KRX 응답 구조를 확인할 수 없습니다.")
    for key in ("OutBlock_1", "outBlock_1", "data"):
        rows = payload.get(key)
        if isinstance(rows, list) and all(isinstance(row, dict) for row in rows):
            return rows
    code = str(payload.get("resultCode", "")).strip()
    if code and code not in {"0", "000"}:
        raise KRXProviderError("KRX_PROVIDER_REJECTED", "KRX가 요청을 거부했습니다. 서비스 승인과 기준일을 확인해 주세요.", True)
    raise KRXProviderError("KRX_SCHEMA_UNSUPPORTED", f"KRX 응답에서 {label} 목록을 찾지 못했습니다.")


class KOSDAQClient:
    """KRX KOSDAQ index, security master and daily trading data client."""

    def __init__(self, timeout_seconds: float = 15.0):
        self.timeout_seconds = timeout_seconds
        self.urls = {
            "index": krx_kosdaq_index_api_url(),
            "stocks": krx_kosdaq_stock_base_api_url(),
            "daily": krx_kosdaq_daily_stock_api_url(),
        }
        self._cache: dict[tuple[str, str], list[dict[str, Any]]] = {}

    def fetch(self, kind: str, base_date: date) -> list[dict[str, Any]]:
        api_key = krx_api_key()
        if not api_key or api_key.casefold() in {"your_krx_api_key_here", "changeme", "replace_me"}:
            raise KRXProviderError("KRX_CREDENTIALS_MISSING", "backend/.env의 KRX_API_KEY 설정을 확인해 주세요.")
        if kind not in self.urls:
            raise KRXProviderError("KRX_SCHEMA_UNSUPPORTED", "지원하지 않는 KRX 데이터 종류입니다.")
        date_key = base_date.strftime("%Y%m%d")
        cache_key = (kind, date_key)
        if cache_key in self._cache:
            return self._cache[cache_key]
        request = Request(
            self.urls[kind] + "?" + urlencode({"basDd": date_key}),
            headers={
                krx_auth_header(): api_key,
                "Accept": "application/json",
                "User-Agent": "Finance-Report-KOSDAQ-V1",
            },
            method="GET",
        )
        try:
            with urlopen(request, timeout=self.timeout_seconds) as response:
                body = response.read()
        except HTTPError as exc:
            if exc.code == 404:
                # KRX also returns 404 when a requested trading date has no published rows.
                return []
            if exc.code in {401, 403}:
                raise KRXProviderError("KRX_AUTH_FAILED", "KRX 인증 또는 해당 API 이용 승인을 확인해 주세요.") from exc
            raise KRXProviderError("KRX_UPSTREAM_ERROR", "KRX API 요청에 실패했습니다.", exc.code >= 500) from exc
        except (URLError, TimeoutError, OSError) as exc:
            raise KRXProviderError("KRX_UPSTREAM_ERROR", "KRX API에 연결할 수 없습니다.", True) from exc
        try:
            payload = json.loads(body.decode("utf-8-sig"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise KRXProviderError("KRX_SCHEMA_UNSUPPORTED", "KRX가 JSON 자료를 반환하지 않았습니다.") from exc
        rows = _rows(payload, {"index": "코스닥 지수", "stocks": "코스닥 종목 기본정보", "daily": "코스닥 일별 종목"}[kind])
        self._cache[cache_key] = rows
        return rows
