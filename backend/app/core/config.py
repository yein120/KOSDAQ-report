from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv


BACKEND_ROOT = Path(__file__).resolve().parents[2]
load_dotenv(BACKEND_ROOT / ".env")


def _resolve_backend_path(value: str) -> Path:
    path = Path(value)
    return path if path.is_absolute() else BACKEND_ROOT / path


def get_setting(name: str, default: str = "") -> str:
    return os.getenv(name, default).strip()


def database_path() -> Path:
    configured = get_setting("ETF_LENS_DATABASE_PATH")
    return _resolve_backend_path(configured) if configured else BACKEND_ROOT / "data" / "etf_lens.sqlite3"


def classification_map_path() -> Path:
    configured = get_setting("ETF_CLASSIFICATION_MAP_PATH")
    return _resolve_backend_path(configured) if configured else BACKEND_ROOT / "data" / "etf_classification.json"


def krx_api_key() -> str:
    return get_setting("KRX_API_KEY")


def krx_api_url() -> str:
    return get_setting(
        "KRX_API_URL",
        "https://data-dbg.krx.co.kr/svc/apis/etp/etf_bydd_trd",
    )


def krx_kosdaq_index_api_url() -> str:
    return get_setting("KRX_KOSDAQ_INDEX_API_URL", "https://data-dbg.krx.co.kr/svc/apis/idx/kosdaq_dd_trd.json")


def krx_kosdaq_stock_base_api_url() -> str:
    return get_setting("KRX_KOSDAQ_STOCK_BASE_API_URL", "https://data-dbg.krx.co.kr/svc/apis/sto/ksq_isu_base_info.json")


def krx_kosdaq_daily_stock_api_url() -> str:
    return get_setting("KRX_KOSDAQ_DAILY_STOCK_API_URL", "https://data-dbg.krx.co.kr/svc/apis/sto/ksq_bydd_trd.json")


def krx_market_cache_seconds() -> int:
    try:
        return min(3600, max(30, int(get_setting("KRX_MARKET_CACHE_SECONDS", "300"))))
    except ValueError:
        return 300


def krx_auth_header() -> str:
    return get_setting("KRX_AUTH_HEADER", "AUTH_KEY")


def krx_request_delay_seconds() -> float:
    raw_value = get_setting("KRX_REQUEST_DELAY_SECONDS", "0.2")
    try:
        return max(0.0, float(raw_value))
    except ValueError:
        return 0.2


def krx_field(name: str, default: str) -> str:
    return get_setting(f"KRX_FIELD_{name.upper()}", default)


def naver_api_hub_key_id() -> str:
    return get_setting("NAVER_API_HUB_KEY_ID") or get_setting("NAVER_CLIENT_ID")


def naver_api_hub_key() -> str:
    return get_setting("NAVER_API_HUB_KEY") or get_setting("NAVER_CLIENT_SECRET")


def naver_news_timeout_seconds() -> float:
    raw_value = get_setting("NAVER_NEWS_TIMEOUT_SECONDS", "10")
    try:
        return min(30.0, max(1.0, float(raw_value)))
    except ValueError:
        return 10.0


def opendart_api_key() -> str:
    return get_setting("OPENDART_API_KEY")


def frontend_origin() -> str:
    return get_setting("FRONTEND_ORIGIN", "http://127.0.0.1:5500")

