# V2-A API 명세 — 후보별 NAVER 뉴스 검색

## API 개요

| 항목 | 내용 |
|---|---|
| 이름 | 저장된 V1 후보의 NAVER 뉴스 검색 |
| Method | `GET` |
| Endpoint | `/api/v1/recommendations/{result_id}/candidates/{etf_code}/news` |
| 목적 | V1 결과에 포함된 공식 상품명을 query로 사용해 NAVER API HUB 뉴스 검색 결과를 반환한다. |
| 성공 | `200 OK` |
| 오류 | `404` 결과/후보 없음, `503` 키 미설정, `502` API HUB 호출/응답 오류, `500` DB 오류 |

Request body/query는 없다. 검색어는 저장된 V1 후보의 `official_name`에서만 가져온다. Browser가 임의 상품명이나 API 인증값을 전송하지 않는다.

## Response 예시

아래는 형식 예시이며 실제 기사 응답이 아니다. 기사 필드 값은 API HUB 응답 그대로 전달한다.

```json
{
  "result_id": "<기존 V1 결과 ID>",
  "etf_code": "<V1 후보 코드>",
  "official_name": "<V1 저장 공식 상품명>",
  "status": "completed",
  "provider": "NAVER_API_HUB",
  "last_build_date": "<API HUB의 lastBuildDate>",
  "received_at": "<서버 UTC 수신 시각>",
  "total": 42,
  "items": [
    {
      "title": "<NAVER 응답 제목>",
      "originallink": "https://<기사 원문 URL>",
      "link": "https://<NAVER 뉴스 URL>",
      "description": "<NAVER 응답 검색 요약>",
      "pubDate": "<NAVER 응답 발행 시각>"
    }
  ]
}
```

검색 성공 후 `items=[]`이면 `status=no_results`. API 결과는 서버/DB/브라우저 저장소에 저장하지 않는다.

## 오류 응답

```json
{
  "detail": {
    "code": "NAVER_RATE_LIMITED",
    "message": "NAVER 뉴스 검색 호출 한도에 도달했습니다. 잠시 후 다시 시도해 주세요."
  }
}
```

| 조건 | HTTP | 코드 |
|---|---:|---|
| V1 result ID 없음 | 404 | `RESULT_NOT_FOUND` |
| ETF 후보 코드가 결과에 없음 | 404 | `CANDIDATE_NOT_FOUND` |
| API HUB Client ID/Secret 미설정 | 503 | `NAVER_CREDENTIALS_MISSING` |
| API HUB 401/403 | 502 | `NAVER_AUTH_OR_PERMISSION_ERROR` |
| API HUB 429 | 502 | `NAVER_RATE_LIMITED` |
| timeout/연결/upstream 오류 | 502 | `NAVER_CONNECTION_ERROR` / `NAVER_PROVIDER_ERROR` |
| 응답 JSON/필드 오류 | 502 | `NAVER_INVALID_RESPONSE` |

키, 원문 응답 오류 본문, 전체 기사 응답을 오류 메시지에 포함하지 않는다.

## 인증·호출 파라미터

| 요소 | 계약 |
|---|---|
| API HUB URL | `https://naverapihub.apigw.ntruss.com/search/v1/news` |
| Headers | `X-NCP-APIGW-API-KEY-ID`, `X-NCP-APIGW-API-KEY`, `Accept: application/json` |
| Query | V1 공식명, `display=3`, `start=1`, `sort=date`, `format=json` |
| 환경 | `NAVER_API_HUB_KEY_ID`, `NAVER_API_HUB_KEY`, `NAVER_NEWS_TIMEOUT_SECONDS` |
| Swagger | 기본 `http://127.0.0.1:8000/docs`; 이번 실행 `http://127.0.0.1:8001/docs` |

응답의 제목·설명·발행일·URL·순서는 직접 표시한다. 네이버 검색결과임을 표시하고 원문 링크를 포함한다. AI 사용, 후처리 선별/정렬, 저장/캐싱은 하지 않는다.

## 관련 파일

| 역할 | 파일 |
|---|---|
| Router | `backend/app/api/routes/news.py` |
| Schema | `backend/app/api/schemas/news.py` |
| Provider client | `backend/app/providers/naver_news_client.py` |
| V1 result repository | `backend/app/repositories/recommendation_repository.py` |

API 규격 근거: [NAVER API HUB 뉴스 명세](https://api.ncloud-docs.com/docs/naver-api-hub-search-news), [요청 헤더 개요](https://api.ncloud-docs.com/docs/naver-api-hub-overview).
