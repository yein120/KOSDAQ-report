from __future__ import annotations

import io
import time
import zipfile
import xml.etree.ElementTree as ET
from threading import Lock
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from app.core.config import opendart_api_key


CORP_CODE_URL = "https://opendart.fss.or.kr/api/corpCode.xml"
_CACHE_TTL_SECONDS = 24 * 60 * 60
_MAX_ARCHIVE_BYTES = 25 * 1024 * 1024


class OpenDARTClient:
    """Resolves a six-digit listed stock code to OpenDART's eight-digit corp_code."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._corp_codes: dict[str, str] = {}
        self._cached_at = 0.0

    def lookup_stock_code(self, stock_code: str) -> tuple[str | None, str]:
        code = str(stock_code or "").strip()
        if len(code) != 6 or not code.isdigit():
            return None, "invalid_stock_code"
        if not opendart_api_key():
            return None, "not_configured"
        try:
            mapping = self._get_mapping()
        except (HTTPError, URLError, TimeoutError, OSError, ValueError, zipfile.BadZipFile, ET.ParseError):
            return None, "temporarily_unavailable"
        corp_code = mapping.get(code)
        return (corp_code, "matched") if corp_code else (None, "not_found")

    def _get_mapping(self) -> dict[str, str]:
        with self._lock:
            now = time.monotonic()
            if self._corp_codes and now - self._cached_at < _CACHE_TTL_SECONDS:
                return self._corp_codes
            key = opendart_api_key()
            if not key:
                return {}
            request_url = f"{CORP_CODE_URL}?{urlencode({'crtfc_key': key})}"
            request = Request(request_url, headers={"User-Agent": "KOSDAQ-Lens/1.0"})
            with urlopen(request, timeout=10) as response:
                archive_bytes = response.read(_MAX_ARCHIVE_BYTES + 1)
            if len(archive_bytes) > _MAX_ARCHIVE_BYTES:
                raise ValueError("OpenDART corpCode archive exceeds size limit")
            with zipfile.ZipFile(io.BytesIO(archive_bytes)) as archive:
                xml_name = next((name for name in archive.namelist() if name.lower().endswith(".xml")), None)
                if not xml_name:
                    raise ValueError("OpenDART corpCode XML is missing")
                root = ET.fromstring(archive.read(xml_name))
            mapping: dict[str, str] = {}
            for item in root.findall("list"):
                stock = (item.findtext("stock_code") or "").strip()
                corp = (item.findtext("corp_code") or "").strip()
                if len(stock) == 6 and stock.isdigit() and len(corp) == 8 and corp.isdigit():
                    mapping[stock] = corp
            if not mapping:
                raise ValueError("OpenDART corpCode mapping is empty")
            self._corp_codes = mapping
            self._cached_at = time.monotonic()
            return self._corp_codes


opendart_client = OpenDARTClient()
