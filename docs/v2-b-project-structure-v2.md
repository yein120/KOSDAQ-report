# 프로젝트 구조 설계서 — V2-B 편입기업 위험 분석

## 1. 기준과 범위

- 기준: [V2-B 요구사항](v2-b-requirements-v2.md), [기능 분해](v2-b-function-breakdown-v2.md), [MVP 계획](v2-b-mvp-plan-v2.md), [V1 요구사항](requirements-v1.md), [V1 API 명세](api-spec-v1.md), [V2-A API 명세](v2-a-api-spec-v2.md).
- 작업 모드: **설계 정합화**. 실제 ETF V1/V2-A 애플리케이션 구조(`backend/` + `frontend/`)에 맞춰 모듈·계약 경계를 확정한다. 코드·DDL·외부 실호출은 승인된 단일 F-ID 구현 요청 시 생성한다.
- 실제 ETF 애플리케이션 구조:
  - `backend/`: FastAPI + Pydantic + Uvicorn + python-dotenv + Python 표준 라이브러리(`sqlite3`, `urllib`, `json`). 계층은 `api/routes → api/schemas → services → providers → repositories → core`.
  - V1 결과 저장소: `backend/data/etf_lens.sqlite3` (`RecommendationRepository.get_readonly(result_id)`로 읽기 전용 조회 가능).
  - V2-A 뉴스 연동: `backend/app/api/routes/news.py`, `backend/app/providers/naver_news_client.py` (`GET /api/v1/recommendations/{result_id}/candidates/{etf_code}/news`, 비저장 실시간 조회).
  - `frontend/`: 별도 정적 서버(`http://127.0.0.1:5500`)의 Vanilla HTML/CSS/JS (`index.html`, `app.js`, `styles.css`).
  - 루트 `webapp/`은 별도 프로젝트 관리 앱/상태 포털이므로 V2-B 구현 대상에서 제외하고 수정하지 않는다.
- 기존 `backend/requirements.txt` 의존성은 `fastapi`, `pydantic`, `uvicorn[standard]`, `python-dotenv` 4종이다. 외부 HTTP/금융/모델 SDK는 공급자와 공식 명세 확인 전 추가하지 않는다.

## 2. 기능과 모듈

| F-ID / R-ID | 모듈·파일 후보 (`backend/` · `frontend/`) | 책임 | 의존성 | T-ID |
|---|---|---|---|---|
| V2B-F-01/R-33 | `backend/app/services/etf_risk/v1_contract.py` | `RecommendationRepository.get_readonly()` 기반 V1 결과 read-only 검증 및 V2-A 독립 공존 | 기존 `RecommendationRepository` | T-33 |
| V2B-F-02~03/R-34~35 | `backend/app/providers/holdings_client.py`, `backend/app/services/etf_risk/holdings_validation.py` | 공식 구성 수집, 기준일·비중·100% 대사 | 구성자료 접근/권리 | T-34,T-35 |
| V2B-F-04~05/R-36~37 | `backend/app/services/etf_risk/entity_resolution.py`, `asset_classification.py` | 공식 기업 ID 및 비기업 자산 유형 확정 | 공식 코드/분류표 | T-36,T-37 |
| V2B-F-06/R-38 | `backend/app/providers/company_data_client.py`, `backend/app/services/etf_risk/metric_quality.py` | 최신 정정 재무제표·필수 계정·기업 ID·기간·연결/별도·단위 품질 검증 | 승인된 출처/지표 정책 | 누락/불일치 기업·ETF 추천 제외 | T-38 |
| V2B-F-07~08/R-39 | `backend/app/providers/company_news_client.py`, `decisions_client.py`, `backend/app/services/etf_risk/company_relevance.py` | 기사에서 확인한 기업 식별정보를 공식 편입 기업 ID와 대조하고, 통과 기사만 기업 전용 검색/쌍별 판정·목록·근거에 연결 | 공식 기업 ID, text scope 권한 | 식별 불가 기사는 제외, 필수 판정 미완료는 후보 제외 | T-39 |
| V2B-F-09/R-40 | `backend/app/services/etf_risk/event_analysis.py` | 사건 묶기, 사실상태/정정/해소/상반 기사 분리 | 입력 텍스트/모델 규칙 | T-40 |
| V2B-F-10~12/R-41~42 | `backend/app/services/etf_risk/risk_policy.py`, `risk_calculation.py` | 코드 기반 결정적 위험 계산·중복 위험 근거 제거 | 승인된 수식·버전 | T-41,T-42 |
| V2B-F-13~15/R-43~46 | `backend/app/services/etf_risk/eligibility.py`, `candidate_summary.py`, `backend/app/api/routes/etf_risk.py`, `backend/app/api/schemas/etf_risk.py`, `frontend/{index.html,app.js,styles.css}` | 100% 완전성 게이트, 추천/제외 분리 API 및 정적 UI 패널 | 모든 선행 데이터 | T-43~46 |
| V2B-F-16~17/R-47~49 | `backend/app/core/config.py`, `backend/app/repositories/risk_repository.py`, `backend/app/services/etf_risk/contracts.py` | 권한·호출예산·V1/V2-A 장애 격리·V3 전달 계약 | 저장/보관 정책 승인 | T-47~49 |
| V2B-F-18/R-50 | `backend/app/providers/company_stock_price_client.py`, `backend/app/services/etf_risk/stock_warning.py` | 기준일 주가와 검증 재무제표의 가치평가 비교, 주식별 경고 상태 및 근거 생성 | 승인된 KRX 가격자료·D-31 정책 | 정책/기준일 불일치면 경고 미산출 및 후보 차단 | T-50 |

## 3. 제안 폴더/파일 트리

다음은 실제 V1/V2-A 구조(`backend/` + `frontend/`)에 맞춘 V2-B 확장 후보 위치이며 아직 생성하지 않았다.

```text
backend/app/
  main.py                                # 기존 /api/v1 유지 + /api/v2 라우터 마운트
  core/
    config.py                            # 기존 backend/.env 로딩 + V2-B 설정 헬퍼 추가
  api/
    routes/
      recommendations.py                 # 기존 V1 (무수정)
      news.py                            # 기존 V2-A (무수정)
      etf_risk.py                        # 신규 V2-B 라우터
    schemas/
      etf_risk.py                        # 신규 V2-B 요청/응답/진단 스키마
  providers/
    krx_client.py                        # 기존 V1 (무수정)
    naver_news_client.py                 # 기존 V2-A (무수정)
    holdings_client.py                   # 신규 공식 편입내역 provider 인터페이스
    company_data_client.py               # 신규 기업 지표 provider 인터페이스
    company_stock_price_client.py        # 신규 기업 주가 provider (승인된 KRX 명세 후)
    company_news_client.py               # 신규 기업 전용 뉴스 provider 인터페이스
    decisions_client.py                  # 신규 기업-기사 판정 provider 인터페이스
  repositories/
    recommendation_repository.py         # 기존 V1 (get_readonly 읽기 전용 재사용)
    risk_repository.py                   # 신규 V2-B 실행결과 저장소 (저장 정책 승인 후)
  services/
    etf_risk/
      v1_contract.py
      holdings_validation.py
      entity_resolution.py
      asset_classification.py
      metric_quality.py
      company_relevance.py
      event_analysis.py
      risk_policy.py
      risk_calculation.py
      stock_warning.py                    # 주식별 가격-재무자료 경고 계산
      eligibility.py
      candidate_summary.py
      contracts.py
frontend/
  index.html                             # 기존 V1/V2-A 유지 + V2-B 추천/제외 분리 섹션
  app.js                                 # 기존 V1/V2-A 호출 유지 + V2-B 실행/진단 렌더링
  styles.css                             # V2-B 추천/제외 진단 스타일
```

V2-A의 `naver_news_client.py`의 안전한 HTTP/timeout/오류 변환 패턴은 참고할 수 있지만, 상품명 전용 검색과 기업 전용 검색/판정 질문은 분리한다. 실제 provider 구현체는 공식 명세·권한 확정 후 연결하며, 별도 agent 런타임/SDK는 필요성과 권한 확인 전 추가하지 않는다.

## 4. 데이터/API 계약

### API 후보

| 호출자 → 수신자 | 입력 필드·타입 | 출력 필드·타입 | 실패/응답 | 계약 문서 |
|---|---|---|---|---|
| 화면 → `POST /api/v2/etf-risk-runs` | `v1_result_id:string`, 기준일 선택 여부는 정책 승인 후 결정 | `run_id`, 실행 상태, 후보 처리 건수 | 422 유효성, 404 V1 결과 없음, 502 공식자료/제공자 실패를 후보별 상태로 변환, 500 내부 오류 | API 후보 |
| 화면 → `GET /api/v2/etf-risk-runs/{run_id}` | run ID | `v1_result_id`, V2-A 참조, eligible candidates, excluded candidates, company rows, basis/as_of, policy/calculation versions | 404 결과 없음, 500 저장/내부 오류 | API 후보 |
| 화면 → `GET /api/v2/etf-risk-runs/{run_id}/candidates/{candidate_id}/companies` | run/candidate ID | 기업 ID/비중/위험 근거/자료충족도/출처 | 404 후보 없음, 409 분석 미완료 | API 후보 |

상태 코드와 필드는 기존 FastAPI 오류 규약 및 확정된 provider 계약에 맞춰 구현 전 승인한다. 실패한 회사가 포함된 ETF는 결과의 `excluded_candidates`에만 있고 `eligible_candidates`에는 들어가지 않는다.

### 논리 데이터 모델

`V1 result → V2B run → holdings snapshot → holding(asset/entity ID, weight) → company data(metric/evidence) → article → company-article decision → event cluster → risk assessment → candidate eligibility/summary`. 원자료 스냅샷의 권한·저장 가능성을 확인하기 전 DDL 생성 금지. 재현에 필요한 최소 메타/원본 참조/해시/버전은 저장 정책 승인이 필요하다. 기업 동일 자료 캐시는 후보 독립으로 하되, holding weight와 candidate summary는 후보별 분리한다.

## 5. 상태와 오류 흐름

실행 상태 후보: `queued`, `holdings_fetch_failed`, `holdings_invalid`, `entity_mapping_failed`, `data_collection_failed`, `judgment_failed`, `analysis_incomplete`, `calculation_blocked`, `completed`. 후보 자격: `eligible` 또는 `excluded`; `eligible`만 V2-B 추천 영역에 표시한다. `excluded_reasons[]`에는 회사/자산/필드/출처/기준일과 원인 코드를 포함한다. 검색 0건은 조회가 성공했을 때만 결과 상태 `no_articles`로 기록할 수 있고, 그 자체로 위험 없음으로 간주하지 않는다. 미확인·오류·부분 분석은 후보 제외다.

실패 시 기존 V1/V2-A 응답을 별도 조회하고 유지한다. 외부 API 재시도/호출 중복을 막는 idempotency 정책은 공급자 쿼터 승인 뒤 정한다. 재시도 소진/권한 없음은 정상 완료로 변환하지 않는다.

## 6. 실행과 검증

| 항목 | 설계 |
|---|---|
| 환경 변수 (`backend/.env`) | 기존 `ETF_LENS_DATABASE_PATH`, `FRONTEND_ORIGIN` 재사용 + 신규 후보 `HOLDINGS_PROVIDER_*`, `COMPANY_DATA_PROVIDER_*`, `DECISIONS_API_*`, `V2B_*_LIMIT` (`backend/.env.example`에는 자리표시자만) |
| DB | V1 SQLite(`backend/data/etf_lens.sqlite3`)의 `recommendation_results`는 `RecommendationRepository.get_readonly()`로만 읽는다. V2-B 결과 테이블 또는 별도 SQLite 분리는 보관 정책 승인 후 확정하며 V1 테이블 스키마를 수정하지 않는다. |
| 의존성 | 기존 `backend/requirements.txt`(`fastapi`, `pydantic`, `uvicorn[standard]`, `python-dotenv`) + Python 표준 라이브러리(`sqlite3`, `urllib`, `json`) 우선 활용. 외부 SDK는 provider 확정 후 추가 결정 |
| 실행 방식 | Backend: `cd backend` 후 `python -m uvicorn app.main:app --reload` (`http://127.0.0.1:8000`) · Frontend: `cd frontend` 후 `python -m http.server 5500 --bind 127.0.0.1` (`http://127.0.0.1:5500`) |
| 고정자료 검증 | T-33~50: official holdings, weight sum, identity, financial data, company-news evidence, event evidence, scores, incomplete exclusion, stock warning, V1/V2-A preservation |
| 실 API 검증 | 미실행. 출처 권한·이용조건·API 필드 확인 뒤 승인된 제한 테스트 필요 |

## R/F/MVP/API/DB/T 추적

| R-ID | F-ID | MVP 기능 | 모듈/API | T-ID |
|---|---|---|---|---|
| R-33~37 | V2B-F-01~05 | 공식 구성·ID·대사 | holdings adapter/validation | T-33~37 |
| R-38~40 | V2B-F-06~09 | 기업 지표/뉴스/사건 | data/news/decision/event services | T-38~40 |
| R-41~42 | V2B-F-10~12 | 점수/중복 위험 계산 | risk_policy/calculation | T-41,T-42 |
| R-43~46 | V2B-F-13~15 | 완전성 게이트/화면 | eligibility/candidate summary/API | T-43~46 |
| R-47~49 | V2B-F-16~17 | 보안·장애격리·V3 | external policy/repository/contracts | T-47~49 |
| R-50 | V2B-F-18 | 주식별 가격-재무 경고 | company stock price client/stock warning | T-50 |

## 확인 필요 사항과 단계 판정

| 미정 사항 | 담당·방법·시점 | 영향 |
|---|---|---|
| Holdings/기업지표/뉴스/Decisions provider 필드·권한·쿼터 | API·데이터 담당, 연결 구현 전 | adapter 실호출 비활성화 |
| 보관기간·원문/재배포 권리 | 보안/데이터 담당, DB 설계 전 | 저장 구조 확정 불가 |
| 전체 분석 호출량·시간/비용 | API 담당, 공급자 확정 및 표본 프로파일링 후 | 실시간 동기/비동기 처리 선택 |
| 위험 정책/버전 관리 담당 | 도메인 담당, 계산 구현 전 | 위험점수/추천 차단 |

- 판정: **확인 필요(구조 정합화 완료)**. 실제 V1/V2-A 애플리케이션(`backend/` FastAPI/SQLite + `frontend/` 정적 UI) 기준으로 모듈·저장소·실행 경계를 정합화했으나, 공식 편입/기업지표/판정 연동 계약과 위험 계산 정책(D-19~D-31)은 미확정이다.
- 실행 검증: 미실행(설계 정합화만, V2-B 코드/DB 파일 생성 없음).
- 다음 단계: `backend/`에서 한 번에 하나의 승인된 F-ID(권장 시작: `V2B-F-01` V1 읽기 전용 연결 + 고정 fixture 계약 검증 또는 `V2B-F-02~05` 구성/비중/분류 코어)를 지정해 구현에 착수한다.
