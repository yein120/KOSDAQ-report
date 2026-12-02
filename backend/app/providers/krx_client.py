from __future__ import annotations

import json
import time
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit, urlunsplit, parse_qsl
from urllib.request import Request, urlopen

from app.core.config import (
    classification_map_path,
    krx_api_key,
    krx_api_url,
    krx_auth_header,
    krx_field,
    krx_request_delay_seconds,
)


class KRXProviderError(Exception):
    def __init__(self, code: str, message: str, retryable: bool = False):
        super().__init__(message)
        self.code = code
        self.message = message
        self.retryable = retryable


@dataclass(frozen=True)
class ETFDailyRecord:
    base_date: date
    etf_code: str
    official_name: str
    close: float
    nav: float | None
    traded_value: float | None
    net_assets: float | None
    index_name: str | None


def _parse_number(value: Any, *, required: bool = False) -> float | None:
    if value is None:
        if required:
            raise ValueError("required number missing")
        return None
    raw = str(value).strip().replace(",", "")
    if not raw or raw in {"-", "--", "N/A"}:
        if required:
            raise ValueError("required number missing")
        return None
    try:
        return float(raw)
    except ValueError as exc:
        raise ValueError("invalid number") from exc


def _parse_date(value: Any) -> date:
    raw = str(value or "").strip()
    for fmt in ("%Y%m%d", "%Y-%m-%d"):
        try:
            return datetime.strptime(raw, fmt).date()
        except ValueError:
            continue
    raise ValueError("invalid date")


def _rows_from_payload(payload: Any) -> list[dict[str, Any]]:
    if not isinstance(payload, dict):
        raise KRXProviderError("KRX_SCHEMA_UNSUPPORTED", "KRX 응답 구조를 확인할 수 없습니다.")
    for key in ("OutBlock_1", "outBlock_1", "data"):
        rows = payload.get(key)
        if isinstance(rows, list):
            if all(isinstance(row, dict) for row in rows):
                return rows
            break
    if payload.get("resultCode") not in (None, "", "0", 0, "000"):
        raise KRXProviderError("KRX_PROVIDER_REJECTED", "KRX API가 요청을 거부했습니다.", retryable=True)
    raise KRXProviderError("KRX_SCHEMA_UNSUPPORTED", "KRX 응답에서 ETF 일별자료 목록을 찾지 못했습니다.")


class KRXClient:
    """KRX ETF daily trading client. Credentials are read only from Backend env."""

    def __init__(self, timeout_seconds: float = 30.0):
        self.timeout_seconds = timeout_seconds
        self.api_url = krx_api_url()
        self._daily_cache: dict[str, list[dict[str, Any]]] = {}

    def fetch_history(
        self, start_date: date, end_date: date
    ) -> tuple[list[ETFDailyRecord], datetime, dict[str, int]]:
        api_key = krx_api_key()
        if not api_key or api_key.casefold() in {"your_krx_api_key_here", "changeme", "replace_me"}:
            raise KRXProviderError(
                "KRX_CREDENTIALS_MISSING",
                "Backend의 KRX_API_KEY 환경변수를 설정해야 합니다.",
            )

        date_field = krx_field("DATE", "BAS_DD")
        code_field = krx_field("CODE", "ISU_CD")
        name_field = krx_field("NAME", "ISU_NM")
        close_field = krx_field("CLOSE", "TDD_CLSPRC")
        nav_field = krx_field("NAV", "NAV")
        traded_value_field = krx_field("TRADED_VALUE", "ACC_TRDVAL")
        net_assets_field = krx_field("NET_ASSETS", "INVSTASST_NETASST_TOTAMT")
        index_field = krx_field("INDEX_NAME", "IDX_IND_NM")

        rows: list[ETFDailyRecord] = []
        missing_close_counts: dict[str, int] = {}
        collected_at = datetime.now(timezone.utc)
        cursor = start_date
        request_count = 0
        while cursor <= end_date:
            # KRX data is daily; skip weekends. Exchange holidays are handled as empty dates.
            if cursor.weekday() < 5:
                was_cached = cursor.isoformat() in self._daily_cache
                response_rows = self._fetch_one_day(cursor, api_key)
                request_count += 1
                for raw in response_rows:
                    try:
                        record_date = _parse_date(raw.get(date_field))
                    except (ValueError, TypeError) as exc:
                        raise KRXProviderError(
                            "KRX_SCHEMA_UNSUPPORTED",
                            f"KRX 기준일 필드 '{date_field}'가 없거나 지원하지 않는 날짜 형식입니다.",
                        ) from exc
                    if record_date != cursor:
                        raise KRXProviderError(
                            "KRX_SCHEMA_UNSUPPORTED",
                            f"KRX 기준일 필드 '{date_field}' 값이 요청 기준일과 다릅니다.",
                        )

                    code = str(raw.get(code_field, "")).strip()
                    name = str(raw.get(name_field, "")).strip()
                    if not code or not name:
                        raise KRXProviderError(
                            "KRX_SCHEMA_UNSUPPORTED",
                            f"KRX 종목코드 필드 '{code_field}' 또는 종목명 필드 '{name_field}'가 비어 있습니다.",
                        )
                    if close_field not in raw:
                        raise KRXProviderError(
                            "KRX_SCHEMA_UNSUPPORTED",
                            f"KRX 응답 행에 종가 필드 '{close_field}'가 없습니다.",
                        )
                    try:
                        close = _parse_number(raw.get(close_field))
                    except (ValueError, TypeError) as exc:
                        raise KRXProviderError(
                            "KRX_SCHEMA_UNSUPPORTED",
                            f"KRX 종가 필드 '{close_field}' 값이 숫자 형식이 아닙니다.",
                        ) from exc
                    if close is None or close <= 0:
                        # Omit this observation without invalidating every other date for the ETF.
                        # Metrics never fill or interpolate the missing close.
                        missing_close_counts[code] = missing_close_counts.get(code, 0) + 1
                        continue
                    try:
                        nav = _parse_number(raw.get(nav_field))
                        traded_value = _parse_number(raw.get(traded_value_field))
                        net_assets = _parse_number(raw.get(net_assets_field))
                    except (ValueError, TypeError) as exc:
                        raise KRXProviderError(
                            "KRX_SCHEMA_UNSUPPORTED",
                            "KRX 응답의 NAV·거래대금·순자산총액 수치 필드 형식을 확인해 주세요.",
                        ) from exc
                    rows.append(
                        ETFDailyRecord(
                            base_date=record_date,
                            etf_code=code,
                            official_name=name,
                            close=close,
                            nav=nav if nav is not None and nav > 0 else None,
                            traded_value=traded_value if traded_value is not None and traded_value >= 0 else None,
                            net_assets=net_assets if net_assets is not None and net_assets >= 0 else None,
                            index_name=(str(raw.get(index_field)).strip() or None) if index_field else None,
                        )
                    )
                if not was_cached and krx_request_delay_seconds() > 0 and cursor < end_date:
                    time.sleep(krx_request_delay_seconds())
            cursor += timedelta(days=1)

        collected_at = datetime.now(timezone.utc)
        if request_count == 0:
            raise KRXProviderError("KRX_DATA_UNAVAILABLE", "선택한 관측기간에 조회할 거래일이 없습니다.")
        if not rows:
            raise KRXProviderError("KRX_DATA_UNAVAILABLE", "KRX API에서 선택한 기간의 ETF 자료를 받지 못했습니다.", retryable=True)
        return rows, collected_at, missing_close_counts

    def _fetch_one_day(self, base_date: date, api_key: str) -> list[dict[str, Any]]:
        cache_key = base_date.isoformat()
        if cache_key in self._daily_cache:
            return self._daily_cache[cache_key]
        parsed = urlsplit(self.api_url)
        query = dict(parse_qsl(parsed.query, keep_blank_values=True))
        url = urlunsplit((parsed.scheme, parsed.netloc, parsed.path, urlencode(query), parsed.fragment))
        request = Request(
            url,
            data=json.dumps({"basDd": base_date.strftime("%Y%m%d")}).encode("utf-8"),
            headers={
                krx_auth_header(): api_key,
                "Accept": "application/json",
                "Content-Type": "application/json",
                "User-Agent": "ETF-Lens-V1",
            },
            method="POST",
        )
        try:
            with urlopen(request, timeout=self.timeout_seconds) as response:
                raw_body = response.read()
        except HTTPError as exc:
            if exc.code in {401, 403}:
                raise KRXProviderError("KRX_AUTH_FAILED", "KRX 인증 또는 이용 권한을 확인해 주세요.") from exc
            raise KRXProviderError("KRX_UPSTREAM_ERROR", "KRX API 요청에 실패했습니다.", retryable=exc.code >= 500) from exc
        except (URLError, TimeoutError, OSError) as exc:
            raise KRXProviderError("KRX_UPSTREAM_ERROR", "KRX API에 연결할 수 없습니다.", retryable=True) from exc
        try:
            payload = json.loads(raw_body.decode("utf-8-sig"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise KRXProviderError("KRX_SCHEMA_UNSUPPORTED", "KRX API가 JSON 자료를 반환하지 않았습니다.") from exc
        rows = _rows_from_payload(payload)
        self._daily_cache[cache_key] = rows
        return rows


def is_domestic_equity(record: ETFDailyRecord) -> bool:
    return official_classification(record) == "domestic_equity"


def official_classification(record: ETFDailyRecord) -> str | None:
    classifications = _classification_map()
    code = record.etf_code.strip().upper()
    classification = classifications.get(code)
    if classification is not None:
        return classification
    # Some KRX feeds expose the short code with a leading market prefix.
    if code.startswith("A"):
        return classifications.get(code[1:])
    return None


def has_official_classification(record: ETFDailyRecord) -> bool:
    return official_classification(record) is not None


def classification_version() -> str:
    try:
        payload = json.loads(classification_map_path().read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return "unconfigured"
    version = payload.get("version") if isinstance(payload, dict) else None
    return str(version or "unconfigured")


def _classification_map() -> dict[str, str]:
    try:
        payload = json.loads(classification_map_path().read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}
    if not isinstance(payload, dict) or not isinstance(payload.get("classifications"), dict):
        return {}
    classifications = {
        str(code).strip(): str(value).strip()
        for code, value in payload["classifications"].items()
        if str(code).strip() and str(value).strip()
    }
    aliases = payload.get("code_aliases", {})
    if isinstance(aliases, dict):
        for alias, canonical_code in aliases.items():
            value = classifications.get(str(canonical_code).strip())
            if value:
                classifications[str(alias).strip().upper()] = value
    return classifications
