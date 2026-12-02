from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from app.core.config import (
    naver_api_hub_key,
    naver_api_hub_key_id,
    naver_news_timeout_seconds,
    get_setting,
)


NAVER_NEWS_URL = "https://naverapihub.apigw.ntruss.com/search/v1/news"
MAX_RESPONSE_BYTES = 1024 * 1024


class _NoRedirectHandler(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class NaverNewsError(Exception):
    def __init__(self, code: str, message: str, status_code: int = 502):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


class NaverNewsClient:
    def search(self, query: str) -> dict[str, Any]:
        hub_id, hub_key = get_setting("NAVER_API_HUB_KEY_ID"), get_setting("NAVER_API_HUB_KEY")
        if hub_id or hub_key:
            key_id, key = hub_id, hub_key
        else:
            key_id, key = naver_api_hub_key_id(), naver_api_hub_key()
        if not key_id or not key:
            raise NaverNewsError(
                "NAVER_CREDENTIALS_MISSING",
                "NAVER API HUB 인증정보 한 쌍을 backend/.env에 설정해 주세요. NAVER_API_HUB_KEY_ID/KEY 또는 NAVER_CLIENT_ID/SECRET 이름을 사용할 수 있습니다.",
                status_code=503,
            )

        params = urlencode({
            "query": query,
            "display": 3,
            "start": 1,
            "sort": "date",
            "format": "json",
        })
        request = Request(
            f"{NAVER_NEWS_URL}?{params}",
            headers={
                "Accept": "application/json",
                "X-NCP-APIGW-API-KEY-ID": key_id,
                "X-NCP-APIGW-API-KEY": key,
            },
            method="GET",
        )

        try:
            opener = build_opener(_NoRedirectHandler())
            with opener.open(request, timeout=naver_news_timeout_seconds()) as response:
                body = response.read(MAX_RESPONSE_BYTES + 1)
        except HTTPError as exc:
            if exc.code in (401, 403):
                code = "NAVER_AUTH_OR_PERMISSION_ERROR"
                message = "NAVER API HUB 인증 또는 뉴스 검색 권한을 확인해 주세요."
            elif exc.code == 429:
                code = "NAVER_RATE_LIMITED"
                message = "NAVER 뉴스 검색 호출 한도에 도달했습니다. 잠시 후 다시 시도해 주세요."
            else:
                code = "NAVER_PROVIDER_ERROR"
                message = "NAVER 뉴스 검색 요청을 처리하지 못했습니다."
            raise NaverNewsError(code, message) from None
        except (TimeoutError, URLError, OSError):
            raise NaverNewsError(
                "NAVER_CONNECTION_ERROR",
                "NAVER 뉴스 검색 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.",
            ) from None

        if len(body) > MAX_RESPONSE_BYTES:
            raise NaverNewsError(
                "NAVER_INVALID_RESPONSE",
                "NAVER 뉴스 검색 응답 크기가 허용 범위를 초과했습니다.",
            )

        try:
            payload = json.loads(body.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            raise NaverNewsError(
                "NAVER_INVALID_RESPONSE",
                "NAVER 뉴스 검색 응답 형식을 확인할 수 없습니다.",
            ) from None

        if not isinstance(payload, dict) or not isinstance(payload.get("items"), list):
            raise NaverNewsError(
                "NAVER_INVALID_RESPONSE",
                "NAVER 뉴스 검색 응답 형식을 확인할 수 없습니다.",
            )
        if len(payload["items"]) > 3:
            raise NaverNewsError(
                "NAVER_INVALID_RESPONSE",
                "NAVER 뉴스 검색 응답 형식을 확인할 수 없습니다.",
            )
        if not isinstance(payload.get("total"), int) or isinstance(payload.get("total"), bool):
            raise NaverNewsError(
                "NAVER_INVALID_RESPONSE",
                "NAVER 뉴스 검색 응답 형식을 확인할 수 없습니다.",
            )
        if payload.get("lastBuildDate") is not None and not isinstance(payload["lastBuildDate"], str):
            raise NaverNewsError(
                "NAVER_INVALID_RESPONSE",
                "NAVER 뉴스 검색 응답 형식을 확인할 수 없습니다.",
            )
        for item in payload["items"]:
            if not isinstance(item, dict) or any(
                not isinstance(item.get(field), str)
                for field in ("title", "link", "description", "pubDate")
            ):
                raise NaverNewsError(
                    "NAVER_INVALID_RESPONSE",
                    "NAVER 뉴스 검색 응답 형식을 확인할 수 없습니다.",
                )
            original_link = item.get("originallink")
            if original_link is not None and not isinstance(original_link, str):
                raise NaverNewsError(
                    "NAVER_INVALID_RESPONSE",
                    "NAVER 뉴스 검색 응답 형식을 확인할 수 없습니다.",
                )
            for link in (item["link"], original_link):
                if not link:
                    continue
                parsed_link = urlsplit(link)
                if parsed_link.scheme not in {"http", "https"} or not parsed_link.netloc:
                    raise NaverNewsError(
                        "NAVER_INVALID_RESPONSE",
                        "NAVER 뉴스 검색 응답 형식을 확인할 수 없습니다.",
                    )

        return {
            "last_build_date": payload.get("lastBuildDate"),
            "received_at": datetime.now(timezone.utc),
            "total": payload["total"],
            # Keep provider text, links, and ordering unchanged. Do not persist or forward to AI.
            "items": payload["items"],
        }
