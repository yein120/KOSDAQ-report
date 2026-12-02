# ETF Lens V1 프로젝트 구조 설계서

## 1. 기준과 범위

| 항목 | 내용 |
| --- | --- |
| 설계 기준 | [요구사항 V1](requirements-v1.md), [기능 분해 V1](function-breakdown-v1.md), [MVP 계획 V1](mvp-plan-v1.md), `project-structure-template.md` |
| 설계 범위 | V1 입력부터 KRX 자료 조회, 승인된 필터·산식 계산, 국내주식 ETF 후보 최대 5개 비교까지 |
| 설계 모드 | 문서 설계만. 백엔드·프런트엔드 소스, 설정, 디렉터리, 테스트는 생성하지 않음 |
| 배포 경계 | 사용자가 지정한 대로 백엔드 서버와 프런트엔드 서버를 분리하는 방향 |
| 현재 확인한 구현 | `webapp/`의 FastAPI + Jinja2/정적 JavaScript/CSS + SQLite 프로젝트 관리 앱. ETF Lens 구현은 아님 |
| 기술 선택 상태 | FastAPI/Jinja2/SQLite는 현재 프로젝트 관리 앱에서만 확인됨. ETF 백엔드에 FastAPI·SQLite를 재사용하는 것은 제안. React는 저장소에서 확인되지 않았고 프런트엔드 프레임워크는 미정 |
| ID 대응 | 문서에서 `R-V1-01~20 ↔ requirements-v1.md의 R-01~20`, `T-V1-01~20 ↔ T-01~20`으로 대응. `F-V1-01~14`는 기능 분해표 ID 유지 |

### 현 구현과 목표 구조의 구분

| 구분 | 확인 내용 |
| --- | --- |
| 존재하는 코드 경로 | `webapp/app/main.py`, `api/routes/`, `api/schemas/`, `services/`, `repositories/`, `db/`, `templates/`, `static/js/`, `static/css/` |
| 현재 서버·저장소 | FastAPI 앱 하나가 API와 Jinja 페이지를 함께 제공. SQLite 파일 경로는 `DATABASE_PATH` 환경 변수 또는 `webapp/data/project_manager.db` 기본값 |
| 현재 화면 기술 | React 개발 서버 없음. FastAPI가 템플릿과 `/static` 리소스를 제공하고 브라우저 JavaScript가 API를 호출 |
| 현재 도메인 | 프로젝트·작업·일정 관리. ETF 입력, KRX 호출, ETF 계산, ETF 저장 테이블과 후보 화면은 없음 |
| 요청된 목표 경계 | 백엔드 서버와 프런트엔드 서버를 따로 둠. 아래 목표 트리는 설계 제안이며 프런트엔드 프레임워크와 ETF DB 엔진/연결 경로는 아직 승인되지 않음 |

### 구조 선택 비교

| 안 | 경로·구성 | 장점 | 단점 | 상태 |
| --- | --- | --- | --- | --- |
| 현재 앱에 같은 서버로 추가 | `webapp/app`의 기존 FastAPI/Jinja/SQLite 앱에 ETF 라우트·화면 추가 | 기존 실행·오류 응답·DB 연결 패턴을 참고할 수 있어 시작이 단순함 | 프로젝트 관리 도메인과 ETF 도메인이 한 서버·화면·DB 안에 섞이며, 사용자가 요청한 백엔드/프런트엔드 서버 분리와 다름 | 요청된 분리 구조와 맞지 않아 목표안으로 선택하지 않음 |
| 백엔드·프런트엔드 서버 분리 | 독립 `backend/` FastAPI API와 `frontend/` UI 서버; 브라우저가 HTTP API 호출 | 사용자 요청 경계와 일치, 프로젝트 관리 앱을 건드리지 않고 각 서버 책임을 분리할 수 있음 | CORS, API 주소 설정, 두 서버의 실행·검증 절차가 추가됨. 프런트엔드 프레임워크를 선택해야 함 | 목표 구조 제안. 이 문서에서 프런트엔드 프레임워크/DB는 미정으로 유지 |

현재 `webapp/`은 별도 프로젝트 관리 앱이므로 ETF 코드를 거기에 병합하지 않고 분리 경로를 제안한다. 백엔드는 기존 FastAPI 계층 구성을 참고할 수 있다. 프런트엔드는 React를 포함해 특정 도구를 사실로 확정하지 않는다.

## 2. 기능과 모듈

| F-ID / R-ID | 모듈·파일(목표 경로) | 책임·입력 → 출력 | 의존성·오류 경계 | T-ID |
| --- | --- | --- | --- | --- |
| F-V1-01 / R-V1-01~02 | Frontend `src/pages/RecommendationPage`, `src/components/ConditionForm` | 투자금·기간·테마·성향 선택값 → API 요청 초안. 화면은 수치·순위를 계산하지 않음 | 선택지/형식 오류를 필드에 표시. 구체 프레임워크/컴포넌트 문법 미정 | T-V1-01~02 |
| F-V1-02 / R-V1-01~02, R-V1-13 | Backend `app/api/routes/recommendations.py`, `app/api/schemas/recommendation.py` | JSON 입력 검증 및 추천 실행 호출 → 형식화한 결과 또는 오류 응답 | FastAPI 요청 검증, 앱 공통 오류 매핑. 요청 필드 범위·기간 ID는 미정 | T-V1-01~02, T-V1-13 |
| F-V1-03 / R-V1-03, R-V1-07, R-V1-14~15, R-V1-18 | `app/providers/krx_client.py`, `app/services/market_data_service.py` | 기준일/필요 자료 필드 → KRX ETF 자료, 실제 기준일·수집시각·출처·조회상태 | 인증·네트워크·호출제한·응답변경은 provider 경계에서 구분. 정확한 KRX 필드/과거조회 계약 확인 필요 | T-V1-03, T-V1-07, T-V1-14~15, T-V1-18 |
| F-V1-04~06 / R-V1-04~06, R-V1-10 | `app/services/candidate_service.py` | ETF 원자료·투자금·테마 ID·분류/매핑 기준 → 국내주식형·매수 가능·테마 적격 후보와 사유 | 미확인 분류/매핑은 후보로 추정하지 않음. 매수 가격·단위와 승인 매핑 기준 미정 시 판정 차단 | T-V1-04~06, T-V1-10 |
| F-V1-07~08 / R-V1-07~08 | `app/services/metrics_service.py` | KRX 종가·거래대금·순자산총액·NAV, 관측 구간 → 수익률·변동성·MDD·유동성·규모·괴리율 및 품질 상태 | 투자기간 매핑·연환산 A·표본수·단위·정밀도 미정. 미승인 계산은 수행하지 않음 | T-V1-07~08 |
| F-V1-09~10 / R-V1-09~11 | `app/services/candidate_service.py`, `app/services/ranking_service.py` | 지표·성향·기준 버전 → 필터별 결과, 승인된 순위 최대 5개 | 가중치·필터 임계값·정규화·동점 기준 미승인 시 기본값을 쓰지 않고 `RULESET_NOT_APPROVED`로 종료 | T-V1-09~11 |
| F-V1-11 / R-V1-11~12, 20 | `app/services/recommendation_service.py`, `app/api/schemas/recommendation.py` | 입력·후보·자료/규칙 버전 → result ID, 후보 DTO, 상태·근거 | 후보 코드(문자열, 앞자리 0 유지)와 KRX 공식 종목명을 그대로 보존; 직렬화/필수값 오류는 결과 차단 | T-V1-11~12, 20 |
| F-V1-12 / R-V1-11~15, 19 | Frontend `src/components/CandidateComparison`, `CandidateCard`, `StatusNotice` | API 응답 → 순위·비교 지표·근거·기준일·자료 상태 표시 | 서버의 순서와 실제 개수를 보존. 부분 자료/이전 결과는 최신 실데이터와 구분 | T-V1-11~15, 19 |
| F-V1-13 / R-V1-15~18, 20 | `app/repositories/recommendation_repository.py`, `app/db/connection.py`, `app/db/schema.sql` | 실행 입력 요약·후보·기준 버전·기준일 → result ID로 재조회 가능한 최소 결과 기록 | 트랜잭션 실패/중복 실행/보관 만료 분리. KRX 원문 저장은 사용조건 승인 전 보장하지 않음 | T-V1-15~18, 20 |
| F-V1-14 / R-V1-13~18 | Backend `app/api/errors.py`, Frontend `src/components/StatusNotice` | 내부 오류 범주 → 안전한 HTTP/JSON 오류와 사용자 메시지 | 인증키·원문 요청·내부 경로를 로그/응답에서 제거. 외부 장애는 재시도 가능 여부 구분 | T-V1-13~18 |

### 목표 폴더·파일 구조(제안)

아래는 생성하지 않은 설계 대상이다. `backend/`·`frontend/`가 실제 저장소에 존재한다는 뜻이 아니다. 프런트엔드 확장자와 빌드/실행 파일은 프레임워크 선택 후 결정한다.

```text
backend/                              # 신규 목표: API 서버 (FastAPI 제안)
├── README.md                         # 설치·환경변수·실행·API/검증 안내
├── requirements.txt                  # 승인된 백엔드 최소 의존성만
└── app/
    ├── main.py                       # 앱·CORS·라우터·공통 예외 등록
    ├── core/
    │   └── config.py                 # 환경변수 읽기, 값 자체는 비노출
    ├── api/
    │   ├── routes/
    │   │   ├── health.py             # 서버 상태
    │   │   └── recommendations.py    # 옵션·추천 실행·결과 조회
    │   ├── schemas/
    │   │   └── recommendation.py     # Pydantic 요청/응답 DTO
    │   └── errors.py                 # 공통 오류 타입/응답 변환
    ├── providers/
    │   └── krx_client.py             # KRX 인증·HTTP·응답 파싱 어댑터
    ├── services/
    │   ├── recommendation_service.py # 전체 V1 흐름 조립
    │   ├── market_data_service.py    # 기준일·출처·품질 상태
    │   ├── candidate_service.py      # 분류·투자금·테마·성향 필터
    │   ├── metrics_service.py        # 승인 산식 계산만
    │   └── ranking_service.py        # 승인 점수·동점·상위 5
    ├── repositories/
    │   └── recommendation_repository.py
    └── db/
        ├── connection.py
        └── schema.sql                # 최소 실행/후보 결과 기록
frontend/                             # 신규 목표: 별도 UI 개발/제공 서버
├── README.md                         # 백엔드 주소·실행·수동 확인
└── src/
    ├── pages/
    │   └── RecommendationPage        # V1 조건 입력과 결과 화면
    ├── components/
    │   ├── ConditionForm
    │   ├── CandidateComparison
    │   ├── CandidateCard
    │   └── StatusNotice
    ├── services/
    │   └── recommendationsApi        # 백엔드 호출과 오류 정규화
    └── styles/
        └── app                       # 기본 레이아웃과 상태 스타일
```

이 구조는 웹/Agent 템플릿의 `agents/`, `vectorstores/`, 별도 AI 서버, DART·뉴스 모듈을 만들지 않는다. V1은 결정적 계산이며 AI/LLM이 요구되지 않는다. 프런트엔드는 사용자가 요청한 독립 서버 경계만 반영했으며 React/Vite 등 특정 도구는 승인 전 구조 예시로만 둔다.

## 3. 폴더와 파일 구조

| 경로 | 상태 | 역할·근거 |
| --- | --- | --- |
| `webapp/app/main.py` | 현재 존재 | PM FastAPI 앱 진입점. ETF 라우터 없음 |
| `webapp/app/api/routes/`, `schemas/` | 현재 존재 | PM 도메인의 요청·응답. FastAPI 계층 분리 패턴은 참고 가능 |
| `webapp/app/services/`, `repositories/` | 현재 존재 | PM 서비스 규칙 및 SQLite 접근. ETF 규칙 재사용 불가 |
| `webapp/app/db/` | 현재 존재 | PM SQLite 연결·`projects`/`tasks` 스키마 |
| `webapp/app/templates/`, `static/` | 현재 존재 | PM 화면을 FastAPI가 제공. 별도 프런트엔드 서버가 아니며 ETF 화면 없음 |
| `backend/app/...` | 목표 제안, 미생성 | ETF 전용 API 및 규칙 처리. FastAPI 사용은 현재 코드 관례에 따른 제안 |
| `frontend/src/...` | 목표 제안, 미생성 | 별도 UI 서버의 V1 입력·비교 화면. 프레임워크/확장자 미정 |
| ETF SQLite 파일/스키마 | 목표 미정 | 현재 PM DB 파일을 ETF 저장소로 공유하지 않음. SQLite 재사용 여부와 별도 파일 경로는 확인 필요 |

## 4. 데이터와 API 계약

API URL은 별도 서버 간 논리 계약 후보이며 구현 경로로 확정된 사실이 아니다. 정확한 테마·성향 선택지 ID, 금액 범위, 기간 단위와 응답 필드는 요구사항 승인 후 고정한다.

| 호출자 → 수신자 | 입력 필드·타입 | 출력 필드·타입 | 실패 코드·응답 | 계약 문서 |
| --- | --- | --- | --- | --- |
| Frontend → Backend `GET /health` | 없음 | `{status: string}` | 접속 실패/비정상 상태(HTTP 코드 확정 필요) | 이 문서; API spec 후속 작성 |
| Frontend → Backend `GET /api/v1/options` (후보) | 없음 | `themes[]`, `risk_profiles[]`, `investment_periods[]`, `options_version` — 요소 형식 미정 | 옵션 미설정/조회 실패. route 확정 필요 | 이 문서; R-V1-01~02 |
| Frontend → Backend `POST /api/v1/recommendations` (후보) | JSON: `investment_amount`(KRW 정수 제안), `investment_period_id`(string), `theme_id`(string), `risk_profile_id`(string), 옵션 버전(string, 필요 여부 미정) | `result_id`(opaque string), `status`, `candidate_count`(0~5), `as_of_date`(ISO date), `collected_at`(ISO datetime), `source`(`KRX`), `data_mode`(`LIVE_API`/`FIXTURE`), `rule_version`, `candidates[]` | `VALIDATION_ERROR`(기존 형식 검증은 422), `KRX_UPSTREAM_ERROR`(502 제안), `STORAGE_ERROR`(500 패턴 존재). 기준 미승인은 처리완료 응답이 아닌 실패/차단 상태. HTTP 매핑은 API 계약에서 확정 | 이 문서; R-V1-01~18 |
| Frontend → Backend `GET /api/v1/recommendations/{result_id}` (후보) | 경로 `result_id`: string | 생성 당시의 입력 요약·상태·기준일/버전·후보 배열 | 결과 없음·저장 오류. 상세 status 미정 | 이 문서; R-V1-16~17,20 |
| Backend → KRX API | 인증은 Backend 환경변수에서만 읽고 KRX 요청 헤더로 전달. 종목코드/조회 기간/기준일 필드는 실제 API 명세 확인 후 정의 | KRX 원 응답을 내부 `MarketDataRecord`로 변환: ETF 코드, 공식명, 분류 필드, 거래일, 종가, 거래대금, NAV/추정NAV, 순자산총액 등 실제 제공 항목만 | 인증·네트워크·호출제한·형식변경을 `KRX_UPSTREAM_ERROR` 세부 원인으로 기록; 인증값·원문 전체를 사용자 응답/로그에 노출하지 않음 | `requirements-v1.md`의 KRX 확인 항목; API 계약 후속 |

### 내부 타입 계약(논리 모델)

| 타입 | 필드·형식 | 규칙 |
| --- | --- | --- |
| `RecommendationRequest` | amount: 정수 금액 후보, period/theme/profile: 선택 ID 문자열 | 네 입력을 모두 받는다. 금액 범위·기간/선택지 정의는 미정. 화면 값도 Backend에서 재검증 |
| `SourceStatus` | `source`, `data_mode`, `as_of_date`, `collected_at`, `is_previous_data`, `quality_status` | KRX 가격 기준일과 실제 수집시각 구분. 라이브 API 결과와 검증용 fixture를 혼동하지 않음 |
| `MetricValue` | `metric_id`, `value`(number 또는 null), `unit`, `observation_start`, `observation_end`, `source_as_of`, `calculation_status` | 결측/미계산 사유 보존. 미승인 공식·파라미터를 적용하지 않음 |
| `CandidateResult` | `etf_code`(string), `official_name`(KRX 원문 string), `rank`(integer), `score`(number/null), `metrics[]`, `theme_evidence[]`, `filter_results[]` | 점수·순위는 승인된 규칙이 있을 때만 제공. 후보 수는 최대 5, 실제 수 그대로 |
| `RecommendationResult` | `result_id`, `status`, 요청 요약, `source_status`, `rule_version`, `candidate_count`, `candidates[]` | V2는 result ID/후보 코드/공식명 참조가 가능하도록 보존. 후속 버전 기능 자체는 포함하지 않음 |

`status` 후보: `COMPLETED`, `NO_THEME_MATCH`, `NO_ELIGIBLE_CANDIDATES`, `DATA_INSUFFICIENT`, `RULESET_NOT_APPROVED`, `KRX_UPSTREAM_ERROR`, `STORAGE_ERROR`. 정상적인 후보 0개와 API 실패는 다르게 표시한다. 이름과 HTTP 코드 매핑은 구현 API 계약에서 검토한다.

### 데이터 기준일·출처

- ETF 기준정보·가격자료 출처는 KRX API다. 정확한 API 상품, 제공 필드명·타입, 과거 기간 조회 범위, 기준일별 응답과 정정 정책은 확인되지 않아 adapter에서만 다룬다.
- `as_of_date`는 자료가 나타내는 거래 기준일, `collected_at`은 요청/수집 시각이다. 휴장일에 직전 거래일을 쓰면 `is_previous_data=true`와 사용한 기준일을 표시한다.
- 기존 문서의 시연 결정은 실 API 호출이다. 자격증명·실제 접속은 미검증 상태다. `data_mode=LIVE_API`는 실제 호출 성공 뒤에만 설정한다. fixture를 쓰는 검증이 승인되더라도 `FIXTURE`로 분리하고 실데이터처럼 표시하지 않는다.
- 총보수·추적오차·분배율 등 승인된 KRX/API 필드로 확인하지 못한 값은 저장·계산·순위에 포함하지 않는다. DART와 뉴스는 V1에 포함하지 않는다.
- KRX 원문 저장·재배포 권한은 미확정이다. 저장소는 승인된 범위의 정규화 값/결과만 보존하도록 설계하며 원문 보관 전 이용조건을 확인한다.

## 5. 상태와 오류 흐름

| 상황 | Backend 처리·응답 | Frontend 표시/복구 |
| --- | --- | --- |
| 입력 대기/검증 실패 | 요청 전에 검증하거나 `VALIDATION_ERROR` 반환 | 네 입력값을 유지하고 필드별 수정 안내 |
| 기준 미승인 | 필터·지표·점수 기준이 없으면 계산을 진행하지 않고 `RULESET_NOT_APPROVED` 상태/차단 사유 반환 | 완료된 후보 순위처럼 표현하지 않고 필요한 기준 미확정 안내 |
| 진행 중 | 실행 단위/요청 ID로 처리 단계 추적(세부 비동기 구조 미정) | 중복 제출을 막고 대기 상태 표시. 타임아웃 시 재시도 안내 |
| KRX 호출 실패 | `KRX_UPSTREAM_ERROR`; 인증·제한·네트워크 오류를 운영 로그의 안전한 범주로 기록 | 실 API 실패로 명시하고 후보 결과를 성공처럼 표시하지 않음. 사용자의 재시도 안내 |
| KRX 일부 필드/이력 결측 | 자료 부족과 API 장애 분리. 승인된 부분자료 정책이 없으면 해당 지표/후보를 임의 보정하지 않음 | 후보/지표 제외 사유와 데이터 품질 상태를 보임. 이전 결과는 기준일과 함께 별도 표기 |
| 테마 매칭 0건 | `NO_THEME_MATCH`, 매핑 근거 없음 상태 | 후보 0건과 구분하고 테마 조건/매핑 근거 부족 안내 |
| 필터 통과 후보 0건 또는 5개 미만 | `NO_ELIGIBLE_CANDIDATES` 또는 완료 후보 수(0~4) | 실제 개수만 표시. 기준 완화/후보 채움을 하지 않음 |
| 저장 실패 | 트랜잭션 롤백, `STORAGE_ERROR`; 저장 실패를 성공으로 기록하지 않음 | 저장되지 않은 결과 ID를 재조회 가능한 것처럼 제공하지 않음. 재시도 시 중복 방지 기준 적용 |
| 결과 조회 실패/만료 | not-found 또는 보존 만료 구분(코드 정책 미정) | 결과 참조 불가 사유와 새 추천 실행 필요 여부 안내 |
| 미처리 내부 오류 | 공통 500 오류 형식. 상세 로그는 서버에만 기록 | 안전한 일반 오류 문구, 내부 경로·인증정보 비노출 |

기존 앱의 오류 봉투는 `{ "error": { "code": "...", "message": "...", "field_errors": {} }}`이며 검증 422, 저장 오류 500을 사용한다. 이는 PM 앱의 사실이다. ETF API가 이를 재사용/확장할지는 계약 승인 필요다. Backend/Frontend 서버 분리 시 Backend CORS allowlist가 필요하며 허용 origin 환경변수명·개발 origin은 아직 미정이다.

## 6. 실행과 검증

### 의존성·환경 변수

| 이름 | 현재/목표 | 용도 | 비밀값 여부·상태 |
| --- | --- | --- | --- |
| `DATABASE_PATH` | 현재 `webapp/app/core/config.py`에서 사용 | PM SQLite 파일 경로 | 경로 설정, 실제 ETF 백엔드의 DB 경로로 공유하지 않음 |
| `KRX_API_KEY` | ETF 목표 환경변수 이름 제안 | KRX API 인증값을 Backend만 읽음 | 비밀값. 이름 및 KRX 인증 헤더 연결은 구현 전 확인. 값은 문서에 기록하지 않음 |
| `ETF_LENS_DATABASE_PATH` | 분리 백엔드용 이름 제안 | ETF 전용 SQLite 파일 경로를 설정하는 안 | 민감 비밀값 아님. SQLite 선택/별도 파일 정책 승인 필요 |
| `FRONTEND_ORIGIN` | 분리 백엔드 CORS 설정 이름 제안 | 허용된 프런트엔드 origin | 실제 주소는 값으로 문서화하지 않음; 명칭/배포 origin 확인 필요 |
| Frontend API base URL | 프런트 개발 도구에 따라 환경변수명 결정 | Frontend가 Backend 주소 호출 | React/Vite 및 환경 변수 규칙 미확정. `VITE_*` 이름은 승인 없이 고정하지 않음 |

비밀값은 `.env.example`에 예시 placeholder로만 두고 `.env`는 커밋하지 않는다. 이 설계 단계에서는 `.env.example` 또는 `.gitignore`를 만들거나 수정하지 않는다. V1에 OpenAI/Gemini·LLM·DART·뉴스 키는 필요하지 않다.

### 현재 앱 실행과 목표 실행의 구분

| 구분 | 절차 | 상태 |
| --- | --- | --- |
| 현재 PM 앱 | PowerShell에서 `cd webapp`; `.venv/Scripts/python.exe -m uvicorn app.main:app --reload` | README에 기재된 현재 앱 실행법. ETF Lens 실행법이 아님 |
| 목표 Backend | `backend/` 위치와 FastAPI 채택이 승인된 뒤 venv·의존성 설치, `uvicorn app.main:app --reload` 후보 | 설계 예시일 뿐 실제 파일/의존성/서버 미생성. 포트·호스트·명령 확정 안 됨 |
| 목표 Frontend | 승인한 프런트엔드 도구의 개발 서버에서 UI 실행, Backend 주소 설정, 브라우저에서 후보 비교 | 프레임워크·명령·포트 미정. 임의 명령을 실행 방법으로 보장하지 않음 |

### 검증 계획(실행하지 않음)

| 검증 | T-ID | 입력·절차 | 기대 확인 | 실제 결과 |
| --- | --- | --- | --- | --- |
| 요청 DTO/입력 검증 | T-V1-01~02 | 네 필드 유효·누락·잘못된 선택지 요청 | 정상만 처리 시작, 오류 필드 표시 | 미실행 — 구조 설계 단계 |
| KRX adapter/기준일 | T-V1-03,07,14~15,18 | 승인된 실 API에서 기준일·가격자료 요청, 인증/장애 응답 분리 | 출처·자료 기준일·수집시각 확인, 실패 시 정상 후보 금지 | 미실행 — 자격증명·필드 계약·코드 없음 |
| 분류·매수·테마 | T-V1-04~06,11 | 국내/비대상/불명·예산 경계·테마 근거/무근거 사례 | 승인 규칙 적용, 분류/테마 근거가 없으면 명시적 제외/상태 | 미실행 — 정책 미확정 |
| 정량·위험·정렬 | T-V1-08~10 | 고정 가격열과 승인된 기간/필터/점수 규칙 | 사전 계산값과 정렬 재현; 5개 미만은 자동완화 없음 | 미실행 — 기간 연결·가중치·임계값 미확정 |
| 응답·화면·실행 기록 | T-V1-11~12,16,20 | result ID·후보 식별자·공식명·근거 응답을 저장/조회 | 0~5개 실제 개수, KRX 코드와 공식명·버전 보존 | 미실행 — 목표 코드/스키마 없음 |
| 처리·오류·보안 | T-V1-13~19 | 중복 요청, 일부 데이터, 저장·업스트림 실패, 민감정보 검사 | 상태 분리, 안전한 오류, 키 미노출, 제한 문구 확인 | 미실행 — 목표 코드 없음 |

현재 저장소의 자동 테스트/ETF 수동 확인 결과를 이 설계에서 실행하거나 주장하지 않는다. `docs/test-scenario-*.md` 파일은 확인되지 않았다.

## 확인 필요 사항과 단계 판정

| 미정 사항 | 담당·확인 방법·시점 | 영향·진행 가능 범위 |
| --- | --- | --- |
| React 등 Frontend 프레임워크와 패키지·빌드 도구 | 사용자/팀 결정; 실제 `frontend/` 생성 전에 | 현재 React 코드는 발견되지 않음. 제안 구조는 프레임워크 중립적 경로이며, 컴포넌트 파일 확장자·실행 명령 미정 |
| ETF Backend에 FastAPI 사용 여부 및 현재 `webapp/`와의 코드 관계 | 사용자/팀 승인; 구조 생성을 요청할 때 | FastAPI는 PM 앱에서만 사실로 확인. 분리 구조에서 기존 코드를 포팅/공유할지, 관례만 참고할지 미정 |
| ETF 저장소 엔진과 데이터 파일 분리 | 사용자/팀 결정; 저장소 구현 전 | 기존 SQLite를 재사용하는 것이 간단한 제안이나 현재 DB는 PM 전용. ETF 전용 DB 파일/권한/보관 정책 미승인 |
| `requirements-v1.md`의 입력 2개와 이번 사용자 컨텍스트 입력 4개 간 불일치 | 요구사항 담당자; 구현/API 계약 확정 전 | 네 입력 DTO와 화면 계약에 영향. 이 구조 문서는 사용자 지시의 네 입력 기준 |
| 투자기간-관측 구간, 투자금 매수판정, 테마 매칭, 성향 필터·점수·가중치/동점 기준 | 제품/분석 담당자; 계산·정렬 모듈 구현 전 | 코어 서비스는 분리 가능하나 승인 전 계산/정렬을 구현하거나 정상 결과로 표기할 수 없음 |
| KRX API의 실제 인증 헤더, endpoint, 필드명/타입/기준일/이력 및 호출·이용 조건 | 데이터 담당자; 공식 명세와 승인된 실제 호출 확인 | `krx_client`의 세부 요청·응답 계약, 지표 입력 타입과 원자료 보관 범위에 영향 |
| CORS 허용 origin, 서버 주소/포트, 배포 방식 | Backend/Frontend 담당자; 두 서버 연결 전 | 브라우저 요청·실행 명령에 영향. 현재 값 임의 기입 금지 |
| 승인된 환경변수명·테스트 시나리오 및 실제 실행 명령 | 팀; 코드 생성 전에 | 환경 설정·README·T-ID 수동/자동 실행 연결에 영향 |

- 판정: **확인 필요**
- 근거: MVP 기능 F-V1/R-V1/T-V1을 백엔드 API·스키마·서비스·provider·저장소와 별도 프런트 화면으로 연결했다. 현재 코드와 목표 구조를 분리해 사실을 표시했고 입력/출력 계약, KRX 기준일·출처, 오류 흐름, 환경변수 이름 후보 및 실행·검증 절차를 문서화했다. 다만 프런트엔드 서버 분리 외 프레임워크/DB 관계와 핵심 계산 계약, KRX 실제 필드가 미확정이므로 구조를 최종 승인할 수 없다.
- 남은 사항: React 여부, FastAPI 및 SQLite 재사용 범위, 별도 저장소 위치, R-01 입력 충돌, 정량 규칙 승인, KRX 인증/필드/이용조건을 결정해야 한다. 제안 트리는 생성하지 않았다.
- 실행 검증: 해당 없음 — 구조 설계
- 다음 권장 작업: 기술 경계와 V1 계산/API 계약을 확정한 뒤 별도 요청에서 구조 생성 여부를 결정한다.

## 구현 상태 갱신 (2026-11-29)

사용자가 V1 전체 구현을 요청하고 정책 권고안을 승인해 아래 구조를 구현했다. 위의 목표 트리와 미정 기술 표시는 설계 당시 이력으로 남기며 실제 경로는 다음과 같다.

| 영역 | 실제 경로·선택 | 상태·한계 |
| --- | --- | --- |
| Backend | `backend/app/main.py`, `api/routes`, `api/schemas`, `core`, `providers/krx_client.py`, `services`, `repositories` | FastAPI 단독 서버. 환경변수 키와 JSON 필드 매핑으로 KRX 일별자료 요청 코드를 작성. 실제 호출/응답 검증 없음 |
| Frontend | `frontend/index.html`, `app.js`, `styles.css` | HTML/CSS/Vanilla JS 정적 서버. `/api/v1/options`에서 표시명·ID를 로드하고 Backend 추천 API를 호출 |
| 저장소 | SQLite 표준 라이브러리, `backend/data/etf_lens.sqlite3` 기본 경로 | 결과 JSON과 ID 저장. KRX 원자료는 SQLite에 저장하지 않음 |
| 환경 | `backend/.env.example`, `backend/requirements.txt`, 루트 `.gitignore` | 인증키는 `KRX_API_KEY`로만 설정. `.env`는 Git 제외 대상 |
| 실행 | Backend `python -m uvicorn app.main:app --reload`; Frontend `python -m http.server 5500 --bind 127.0.0.1` | 별도 터미널/별도 서버. Frontend origin은 `FRONTEND_ORIGIN` |
| KRX 국내주식 분류 | `backend/data/etf_classification.json` | 빈 초기 템플릿. 공식 분류 필드가 없다면 KRX 공식 근거를 확보해 매핑을 채워야 하며, 빈 상태에서는 추천하지 않고 `DATA_INSUFFICIENT` 반환 |

### 구조 단계 결과

- 판정: **보완 필요** — 코드 경계와 실행명령은 구현됐으나 API 개발 명세/권한·응답 필드, 공식 분류 데이터 및 서버 실행 검증이 남음.
- 실행 검증: 미실행 — 사용자 요청에 따라 테스트와 실 KRX 호출을 수행하지 않음.
