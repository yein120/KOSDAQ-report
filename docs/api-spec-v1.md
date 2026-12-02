# API 명세서 — ETF Lens V1 추천 비교

## 1. API 개요

| 항목 | 내용 |
| --- | --- |
| API 이름 | V1 국내주식 ETF 정량 추천·비교 API |
| 기능 설명 | 선택지 조회, 네 입력 검증, KRX 기준자료 수집, 국내주식형/예산/테마/필수 지표 필터, 성향별 가중 점수, 최대 5개 결과 저장·조회 |
| Method | `GET`, `POST` |
| Endpoint | `/api/v1/options`, `/api/v1/recommendations`, `/api/v1/recommendations/{result_id}`, `/api/v1/recommendations/validate` |
| 성공 상태 코드 | `200 OK` |
| 실패 상태 코드 | `404`, `422`, `500`, `502`, `503` |
| ID 연결 | `R-V1-01~20` (기존 `R-01~20`); `F-V1-01~14`; `T-V1-01~20` (기존 `T-01~20`) |

`/api/v1/options`가 승인된 선택지와 `options_version`을 제공한다. `/api/v1/recommendations/validate`는 호환성을 위해 입력 계약 검증만 제공하고, `/api/v1/recommendations`는 전체 추천 흐름을 실행한다. 요구사항 본문의 두 입력은 사용자가 확정한 네 입력으로 구현에서 대체했다. 요구사항 문서 정합성은 별도 보완 대상이다.

`GET /api/v1/options` 예시:

```json
{
  "options_version": "v1.0.0",
  "periods": [{"id": "1y", "label": "1년"}, {"id": "3y", "label": "3년"}, {"id": "5y", "label": "5년"}],
  "themes": [{"id": "semiconductor", "label": "반도체"}],
  "risk_profiles": [{"id": "balanced", "label": "균형형"}]
}
```

위 배열은 응답 구조 예시이며 생략한 배열 항목은 실제 코드에서 반환된다.

## 2. Request Body

| 필드명 | 타입 | 필수 여부 | 설명 | 예시 |
| --- | --- | --- | --- | --- |
| `investment_amount` | integer | 필수 | 양의 원화 투자금. 상한·허용 범위는 미정 | `1000000` |
| `options_version` | string | 필수 | `GET /api/v1/options`에서 받은 선택지 버전 | `v1.0.0` |
| `investment_period_id` | string | 필수 | `1y`, `3y`, `5y` | `1y` |
| `theme_id` | string | 필수 | 8개 승인 테마의 ID | `semiconductor` |
| `risk_profile_id` | string | 필수 | `conservative`, `balanced`, `growth`, `aggressive` | `balanced` |

```json
{
  "investment_amount": 1000000,
  "options_version": "v1.0.0",
  "investment_period_id": "1y",
  "theme_id": "semiconductor",
  "risk_profile_id": "balanced"
}
```

추가 필드는 거부한다. 입력 선택지와 버전은 Backend에서 재검증한다. 투자금은 양의 KRW 정수이며 수수료·세금은 예산 비교에 포함하지 않는다.

## 3. Response Body

| 필드명 | 타입 | 설명 | 예시 |
| --- | --- | --- | --- |
| `valid` | boolean literal `true` | 요청 구조와 기본 타입 검증이 통과했음을 나타낸다. 추천 적합성이나 실행 완료를 뜻하지 않는다. | `true` |

```json
{
  "valid": true
}
```

추천 실행 API는 후보 외에도 당시 입력·출처·기준 버전을 결과 ID에 연결한다. `/validate`의 성공 응답은 위의 `{"valid":true}`이며 추천 완료를 뜻하지 않는다.

```json
{
  "result_id": "b8abf6d7-9eaa-4388-bf71-eaf82a326eff",
  "status": "COMPLETED",
  "candidate_count": 1,
  "as_of_date": "2026-11-27",
  "collected_at": "2026-11-29T03:00:00+00:00",
  "source": "KRX",
  "data_mode": "LIVE_API",
  "options_version": "v1.0.0",
  "rule_version": "v1.0.0",
  "theme_mapping_version": "v1.0.0",
  "classification_map_version": "krx-class-v1",
  "observation_period": "1y",
  "request_summary": { "investment_amount": 1000000, "options_version": "v1.0.0", "investment_period_id": "1y", "theme_id": "semiconductor", "risk_profile_id": "balanced" },
  "message": "예시 구조이며 실제 실행 결과가 아닙니다.",
  "excluded_count": 0,
  "excluded_reasons": [],
  "data_quality": { "missing_close_observation_count": 0, "affected_etf_count": 0, "missing_close_policy": "해당 날짜 관측만 제외; 가격 보간·0 대체 없음" },
  "candidates": [{ "rank": 1, "etf_code": "KRX 종목코드", "official_name": "KRX 공식 종목명", "index_name": "KRX 기초지수명", "score": 74.5, "metrics": [], "theme_evidence": [], "filter_results": [] }]
}
```

위 값은 필드 구조 예시이며 실제 ETF 자료/실행 결과가 아니다. API 상태 `DATA_INSUFFICIENT`, `NO_THEME_MATCH`, `NO_ELIGIBLE_CANDIDATES`는 성공한 HTTP 응답에서 후보 수와 이유를 별도로 전달한다.

## 4. 예외 응답

| 상황 | 상태 코드 | 응답 메시지 |
| --- | --- | --- |
| 필수 필드 누락, 잘못된 타입, 0 이하 투자금, 공백 ID, 허용되지 않은 추가 필드 | 422 | FastAPI/Pydantic 기본 `detail` 검증 배열 |
| KRX 인증키 누락 | 503 | `KRX_CREDENTIALS_MISSING`; 키 값은 응답에 포함하지 않음 |
| KRX 인증·네트워크·제공자 거부·응답 형식 오류 | 502 | 안전한 코드·메시지, 원문/인증정보 비노출 |
| 개별 ETF의 일부 날짜 종가값 누락 | 유효한 다른 자료가 있으면 200 결과에 결측 건수 제공; 필수 지표 자료가 부족하면 후보 제외 | 해당 날짜 관측만 제외하고 가격을 보간하지 않음; 기간 시작·최신 기준일, 최근 20거래일 유동성 등 필수 자료가 부족한 ETF만 지표 단계에서 제외 |
| 국내주식형 공식 분류자료 또는 코드 대응 부족 | 200 결과 상태 | `DATA_INSUFFICIENT`; 표준코드·단축코드·분류표 경로 확인 안내 |
| 결과 ID 없음 | 404 | `RESULT_NOT_FOUND` |
| 저장 실패 | 500 | `STORAGE_ERROR` |
| 예상하지 못한 내부 오류 | 500 | FastAPI 일반 내부 오류 응답; 상세 경로·환경변수·비밀값을 반환하지 않음 |

`/validate`와 `/options`는 KRX를 호출하지 않는다. 추천 실행은 KRX 제공자와 SQLite 저장소를 사용하므로 위의 KRX·저장 오류가 적용된다.

## 5. 관련 파일

| 역할 | 파일 경로 |
| --- | --- |
| FastAPI 진입점 | `backend/app/main.py` |
| Router | `backend/app/api/routes/recommendations.py` |
| Schema | `backend/app/api/schemas/recommendations.py` |
| Service | `backend/app/services/recommendation_validation_service.py` |
| 입력 폼·상태 표시 | `frontend/index.html`, `frontend/app.js`, `frontend/styles.css` |
| 선택지·규칙 상수 | `backend/app/core/catalog.py` |
| KRX 연동 | `backend/app/providers/krx_client.py` |
| 지표·점수·흐름 | `backend/app/services/metrics_service.py`, `ranking_service.py`, `recommendation_service.py` |
| 결과 저장·조회 | `backend/app/repositories/recommendation_repository.py` (SQLite) |

프런트엔드는 별도 정적 서버에서 실행하며 `POST` 요청을 Backend로 보낸다. `backend/app/main.py`의 CORS 허용 출처는 `FRONTEND_ORIGIN` 환경 변수로 지정하고, 기본값은 `http://127.0.0.1:5500`이다. 프런트엔드 개발 파일의 API 주소는 `http://127.0.0.1:8000/api/v1`로 고정되어 있다.

로컬 시연 절차(실행은 하지 않음):

1. Backend 의존성 설치 후 `backend/.env.example`을 `.env`로 복사하고 KRX 인증키/응답 필드 계약을 설정
2. Backend 터미널에서 `cd backend` 후 `python -m uvicorn app.main:app --reload` 실행
3. 별도 Frontend 터미널에서 `cd frontend` 후 `python -m http.server 5500 --bind 127.0.0.1` 실행
4. 브라우저에서 `http://127.0.0.1:5500` 열기
5. 금액과 세 선택지를 지정하고 **ETF 후보 비교하기**를 눌러 후보/기준일/근거를 확인

추천 결과에 KRX 코드·공식명·기초지수명, 점수·지표·테마 근거·필터 결과, 기준일·수집시각·규칙 버전·결과 ID가 포함된다. 후보 수는 최대 5이며 부족분을 자동 완화하지 않는다. 화면의 점수는 적격 후보 집합 내 상대 비교값이다.

## 6. Swagger 테스트

| 항목 | 내용 |
| --- | --- |
| Swagger URL | `http://127.0.0.1:8000/docs` (Backend가 로컬 8000 포트에서 실행될 때) |
| 테스트 입력 | 예시 Request Body의 네 입력 및 `options_version` |
| 기대 결과 | `GET /options` 200; `/validate` 정상 200·무효 422; 추천 실행은 인증/필드가 갖춰져야 후보 결과 200 |
| 실행 명령(환경 준비 후) | `cd backend`; `python -m uvicorn app.main:app --reload` |
| 실행 상태 | 미실행 — 이번 요청에서 테스트 실행은 하지 않음 |

## 7. Frontend 연결 계약

| 항목 | 계약 |
| --- | --- |
| Frontend 형식 | 별도 정적 HTML/CSS/JavaScript; 프레임워크·패키지 추가 없음 |
| Frontend 기본 주소 | `http://127.0.0.1:5500` |
| Backend 기본 주소 | `http://127.0.0.1:8000` |
| CORS 환경 변수 | `FRONTEND_ORIGIN` (값은 환경 설정에서 제공; 기본값은 로컬 Frontend 주소) |
| 화면 정상 응답 | `200` 및 `status=COMPLETED`일 때 후보 비교 카드 표시. 정상 결과 0~5건 허용 |
| 화면 자료/정책 오류 | `DATA_INSUFFICIENT`, `NO_THEME_MATCH`, `NO_ELIGIBLE_CANDIDATES`를 후보 성공과 구분 |
| 화면 HTTP 오류 | 422 입력 오류, 502 KRX 오류, 503 인증 미설정, 500 저장 오류를 안내 |
| 실행 여부 | 미실행 — Frontend/Backend 연결 및 실제 KRX 호출은 확인하지 않음 |

### 운영 환경 변수·자료 계약

| 이름 | 용도 |
| --- | --- |
| `KRX_API_KEY` | Backend 전용 KRX 인증키; 코드·로그·응답에 노출 금지 |
| `KRX_API_URL`, `KRX_AUTH_HEADER` | KRX API endpoint 및 인증 헤더 설정 |
| `KRX_FIELD_*` | 공식 개발명세에 따른 응답 필드 매핑 |
| `ETF_CLASSIFICATION_MAP_PATH` | KRX 공식 ETF 전종목 기본정보 기반 버전형 코드별 분류표; `domestic_equity`만 포함, `non_domestic_equity`·`leveraged`·`inverse`·`synthetic`은 제외; 미분류는 제외 |
| `ETF_LENS_DATABASE_PATH` | ETF Lens 실행결과 SQLite 저장경로 |
| `FRONTEND_ORIGIN` | CORS 허용 Frontend origin |

실제 필드명/분류값은 공식 개발 명세·승인된 응답으로 검증해야 한다. 본 작업은 인증키가 없어 KRX 호출을 하지 않았다.

## 구현 단계 판정

- 판정: **보완 필요**
- 근거: `F-V1-01~14`의 입력 선택지·API·KRX 연결·지표·점수·결과 저장/조회·비교 화면 경로를 구현하고 R/F/T 추적을 API 계약에 반영했다. 실제 KRX 응답 필드와 국내주식 분류 자료가 확인되지 않아 `DATA_INSUFFICIENT`로 차단될 수 있다.
- 남은 항목: 공식 ETF API 개발 명세/승인된 응답 필드, 국내주식형 공식 분류표, KRX 자격증명/이용 신청, 종속성 설치, 브라우저/계산 시나리오 실행이 필요하다. 기존 요구사항 본문의 입력 두 개도 네 입력으로 정합화해야 한다.
- 실행 검증: 미실행 — 사용자가 테스트 실행을 요청하지 않음; KRX 실제 호출 금지 요청을 따름
