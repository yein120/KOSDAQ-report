# 프로젝트 구조 설계 — ETF Lens 뉴스 보강 V2-A

## 기준과 판정

- 요구사항: [`v2-a-requirements-v2.md`](v2-a-requirements-v2.md)
- 기능 분해: [`v2-a-function-breakdown-v2.md`](v2-a-function-breakdown-v2.md)
- MVP: [`v2-a-mvp-plan-v2.md`](v2-a-mvp-plan-v2.md)
- 기존 앱: `backend/app` FastAPI/SQLite + `frontend/` 정적 HTML/CSS/JavaScript.
- 구조 판정: **통과(설계)**. 기존 V1 저장소를 읽고 GET 경로를 추가하는 구체 계약이 있다. 새 DB 테이블/새 런타임 패키지는 불필요하다.
- 실행 검증: 설계 단계이므로 미실행.

## 수정/추가 예정 파일

| F-ID / R-ID | 위치 | 책임 | 의존성 | T-ID |
|---|---|---|---|---|
| V2A-F-03/04 | `backend/app/core/config.py` | API HUB 키 ID/Secret, timeout 설정을 환경에서 읽음 | python-dotenv 기존 의존성 | T-23,30 |
| V2A-F-03/04 | `backend/app/providers/naver_news_client.py` | API HUB 단일 GET, JSON 응답, timeout/HTTP 오류를 안전하게 변환 | Python urllib/json 표준 라이브러리 | T-23,24,28 |
| V2A-F-01/02/06 | `backend/app/api/routes/news.py` | V1 repository에서 결과를 읽고 후보 소속 확인 후 provider 호출 | RecommendationRepository read-only 경로 | T-21,22,32 |
| V2A-F-04/06 | `backend/app/api/schemas/news.py` | 뉴스 응답/상태 스키마 | Pydantic 기존 의존성 | T-24,28,31 |
| V2A-F-05/06 | `frontend/index.html`, `frontend/app.js`, `frontend/styles.css` | 후보 카드 뉴스 버튼과 결과/오류 UI | 기존 Vanilla JS | T-25~28,32 |
| V2A-F-03 | `backend/.env.example` | 키 이름과 안전한 자리표시자·조회 수 환경 설정 | 해당 없음 | T-30 |
| 전체 | `docs/v2-a-feature-implementation-v2.md` | 변경·검증 실제 결과 기록 | 구현 후 | T-21~32 |

실제 ETF V1 애플리케이션은 `backend/`와 `frontend/`다. 루트 `webapp/`은 별도 프로젝트 관리 앱/상태 포털이며 이번 기능은 그 코드와 설정을 수정하지 않는다.

## API와 데이터 계약

| 호출자 → 수신자 | 입력 | 출력 | 실패 |
|---|---|---|---|
| 브라우저 → V1 Backend | `GET /api/v1/recommendations/{result_id}/candidates/{etf_code}/news` | `result_id`, `etf_code`, `official_name`, `status`, `provider`, `last_build_date`, `received_at`, `total`, `items[]` | 404 결과/후보 없음, 503 인증 설정 없음, 502 upstream 오류/응답 파손 |
| Backend → V1 저장소 | `result_id` | 기존 추천 JSON을 SQLite read-only 모드로 조회 | 저장소 오류는 500, 결과 없음은 404 |
| Backend → NAVER API HUB | 공식명 `query`, `display=3`, `start=1`, `sort=date`, `format=json`; API HUB Client ID/Secret 헤더 | `lastBuildDate`, `total`, `items` | HTTP 오류·timeout·JSON 오류 |

기사 필드는 `title`, `originallink`, `link`, `description`, `pubDate`. 제공된 순서·텍스트를 보존한다. Client ID/Secret은 응답·로그·HTML에 들어가지 않는다. 뉴스 결과를 DB/브라우저 저장소에 보관하거나 모델로 전송하지 않는다.

## 상태와 오류

1. V1 result_id를 SQLite read-only 모드로 조회(파일/테이블을 만들지 않음) → 없으면 404.
2. result 안에 etf_code 존재 검증 → 없으면 404.
3. 공식명 사용, 인증 설정 확인 → 키 없으면 호출 전에 503.
4. NAVER API HUB 요청 → 401/403/429/timeout/5xx는 502 일반 오류로 변환하며 upstream 원문은 노출하지 않는다.
5. 응답 검증 후 브라우저에 전달 → 0건은 성공 상태 `no_results`; V1 응답/점수는 변경하지 않는다.

## 환경 및 검증

- `NAVER_API_HUB_KEY_ID`: API HUB Client ID
- `NAVER_API_HUB_KEY`: API HUB Client Secret
- `NAVER_NEWS_TIMEOUT_SECONDS`: 요청 timeout (기본값 10초 제안)
- 실제 값은 `backend/.env`에만 두며 문서·예제·화면·로그에 복사하지 않는다.
- 설치 의존성 변경 없음. `urllib` 등 Python 표준 라이브러리 사용.
- 실행: backend에서 기존 실행 명령(`uvicorn app.main:app --reload --port 8000`); frontend 기존 정적 서버 5500.
- 고정 확인: T-21~32 수동 시나리오. 외부 API 실호출은 인증 키가 설정될 때까지 미실행으로 기록.
- 실제 계정 기준 무료/쿼터는 NAVER API HUB 콘솔에서 확인할 책임이 사용자에게 있다.

## 확인 필요와 다음 단계

| 미정 | 확인 방법 | 진행 범위 |
|---|---|---|
| API HUB 인증 키와 뉴스 검색 권한 | NCP 콘솔에서 발급·API 신청, 값은 로컬 `backend/.env`에 저장 | 코드/서버는 키 없이도 기동 가능, live search만 차단 |
| V1 실제 저장 데이터가 `COMPLETED` 후보를 포함하는지 | 기존 V1 추천 실행 결과 조회 | 후보 뉴스 버튼 종단 검증 필요 |

다음 단계: 설계에 따라 뉴스 provider·GET 경로·후보 UI를 구현한다. 사용자 소유의 작업 트리 변경 파일인 `webapp/` 수정과 V2-B 문서/코드는 범위에서 제외한다.
