# ETF 서비스 API 명세 — 초기 연결 상태

## 1. API 개요

현재 제공하는 API는 실제 추천을 생성하지 않는다. V1/V2 데이터/API 연결이 구현되지 않아 실패-안전(fail closed) 상태를 반환한다. 키 설정 여부는 boolean으로만 표시하며 키 값은 반환하지 않는다.

| API 이름 | Method | Endpoint | 설명 | 성공 | 실패 |
|---|---|---|---|---|---|
| ETF 처리 상태 | GET | `/api/etf/status` | V1/V2 준비 상태, 차단 이유, 키 설정 여부(값 미포함) | 200 | 500 |
| V1 추천 실행 요청 | POST | `/api/etf/recommendations` | 산업·테마와 투자성향 두 선택값 검증. 현재는 실행 비활성 | 준비 전 503 | 422, 503 |
| V2-A 뉴스 분석 요청 | POST | `/api/etf/v2-a/news-analysis` | V1 결과 ID 입력 검증. 현재 연결 전 503 | 준비 전 503 | 422, 503 |
| V2-B 기업 위험 분석 요청 | POST | `/api/etf/v2-b/risk-analysis` | V1 결과 ID 입력 검증. 현재 연결 전 503 | 준비 전 503 | 422, 503 |

## 2. Request Body

### POST `/api/etf/recommendations`

| 필드 | 타입 | 필수 | 설명 |
|---|---|---|---|
| `theme_id` | string (1~80자) | 예 | 산업·테마 선택지 ID. 현재 승인 카탈로그가 없어 실행 불가 |
| `risk_profile_id` | string (1~80자) | 예 | 투자성향 선택지 ID. 현재 승인 카탈로그가 없어 실행 불가 |

### POST V2-A/V2-B 분석

| 필드 | 타입 | 필수 | 설명 |
|---|---|---|---|
| `v1_result_id` | string (1~80자) | 예 | V1 실행 결과 ID. 현재 V1 저장/조회 기능이 없어 실행 불가 |

API Key는 request body/query/header에 넣지 않는다. Provider 인증은 추후 Backend 환경 변수에서만 수행한다.

## 3. Response Body

### GET `/api/etf/status` (예시 구조)

```json
{
  "service": "domestic_equity_etf",
  "recommendation_available": false,
  "checked_at": "서버 UTC 시각",
  "stages": [
    {
      "stage": "v1",
      "status": "not_implemented",
      "title": "V1 후보 추천",
      "reasons": ["V1 추천 계산 API가 이 앱에 구현되어 있지 않습니다."],
      "credentials": [{"name": "KRX_AUTH_KEY", "configured": false}]
    }
  ]
}
```

응답의 `checked_at`은 실제 UTC 시각이다. status API는 키 값이 아닌 설정 유무만 표시한다. 이 예시 JSON은 문서 설명용이며 실 API 결과를 복사한 것이 아니다.

## 4. 예외 응답

| 상황 | HTTP | 코드 | 메시지 |
|---|---:|---|---|
| 필수 ID 누락·빈 문자열·공백·잘못된 타입 | 422 | `VALIDATION_ERROR` | 입력값을 확인해 주세요. |
| V1 추천 기준/자료 미구현 | 503 | `ETF_RECOMMENDATION_UNAVAILABLE` | 공식 자료 연결과 추천 기준 검증이 완료되지 않아 추천을 실행하지 않았습니다. |
| V2-A/V2-B upstream 미구현 | 503 | `ETF_ANALYSIS_UNAVAILABLE` | 해당 분석에 필요한 데이터/연결이 준비되지 않아 실행하지 않았습니다. |
| 예상하지 못한 애플리케이션 오류 | 500 | `INTERNAL_ERROR` | 내부 정보가 없는 일반 오류 |

실제 뉴스·기업자료 제공자 연결 시 제공자 타임아웃/연결 실패/거부/잘못된 응답은 별도 ProviderError 처리와 502 계약을 추가한다. 현재 endpoint는 외부 호출을 시도하지 않는다.

## 5. 관련 파일

| 역할 | 파일 |
|---|---|
| Router | `webapp/app/api/routes/etf.py` |
| Schema | `webapp/app/api/schemas/etf.py` |
| Service | `webapp/app/services/etf_service.py` |
| Frontend | `webapp/app/templates/etf.html`, `webapp/app/static/js/etf.js`, `webapp/app/static/css/etf.css` |
| 비밀정보 입력 | `webapp/.env` (Git 제외), 안전한 이름 예시 `webapp/.env.example` |

## 6. 화면/Swagger 확인 방법

| 항목 | 내용 |
|---|---|
| 서비스 화면 | `http://127.0.0.1:8000/etf` |
| Swagger | `http://127.0.0.1:8000/docs` |
| 상태 확인 | `GET /api/etf/status` |
| 추천 요청 예 | `{"theme_id":"sample","risk_profile_id":"sample"}` → 실제 실행 전 503 |
| V2-A 요청 예 | `{"v1_result_id":"sample"}` → 구현 전 503 |
| V2-B 요청 예 | `{"v1_result_id":"sample"}` → 구현 전 503 |

예시 ID는 호출 형식 설명에만 쓴다. 실제 후보나 추천 결과를 의미하지 않는다.
