from __future__ import annotations

import json
import re
import time
from datetime import datetime, timedelta, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.request import Request, urlopen


KIND_URL = "https://kind.krx.co.kr/corpgeneral/corpList.do?method=download&searchType=13&currentPageSize=5000"
SNAPSHOT = Path(__file__).resolve().parents[2] / "data" / "kosdaq_kind_industries.json"


class _KINDTable(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.rows: list[list[str]] = []
        self.cells: list[str] = []
        self.parts: list[str] = []
        self.in_cell = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "tr":
            self.cells = []
        elif tag == "td":
            self.in_cell = True
            self.parts = []

    def handle_data(self, data: str) -> None:
        if self.in_cell:
            self.parts.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag == "td" and self.in_cell:
            self.cells.append(re.sub(r"\s+", " ", " ".join(self.parts)).strip())
            self.in_cell = False
        elif tag == "tr" and self.cells:
            self.rows.append(self.cells)


class KINDIndustryClient:
    """Public KIND listing industries, cached for a day with a dated snapshot fallback."""

    def __init__(self) -> None:
        self._cached: tuple[float, dict[str, dict[str, str]], str, str] | None = None

    def load(self) -> tuple[dict[str, dict[str, str]], str, str]:
        if self._cached and time.monotonic() - self._cached[0] < 86400:
            return self._cached[1:]
        try:
            request = Request(KIND_URL, headers={"User-Agent": "Finance-Report-KOSDAQ-V1"})
            with urlopen(request, timeout=12) as response:
                html = response.read().decode("euc-kr", errors="replace")
            parser = _KINDTable()
            parser.feed(html)
            records = {
                row[2].strip().upper(): {"name": row[0].strip(), "industry": row[3].strip()}
                for row in parser.rows
                if len(row) >= 4 and row[1].strip() == "코스닥"
                and re.fullmatch(r"[A-Za-z0-9]{6}", row[2].strip())
                and row[3].strip()
            }
            if len(records) < 1000:
                raise ValueError("KIND 업종 목록이 불완전합니다.")
            retrieved_date = datetime.now(timezone(timedelta(hours=9))).date().isoformat()
            source = "KIND 상장법인목록"
        except (OSError, ValueError, UnicodeError):
            payload = json.loads(SNAPSHOT.read_text(encoding="utf-8-sig"))
            records = {
                row["code"].upper(): {"name": row["name"], "industry": row["industry"]}
                for row in payload["rows"]
            }
            retrieved_date = payload["retrieved_date"]
            source = "KIND 상장법인목록 저장본"
        self._cached = (time.monotonic(), records, source, retrieved_date)
        return records, source, retrieved_date
