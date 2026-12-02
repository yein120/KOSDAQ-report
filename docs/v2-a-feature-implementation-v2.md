# 기능 구현 계획서 — V2-A 상품 직접 뉴스

> **현 구현 범위 주의:** 이 문서의 상단 기능표는 최초 V2-A 목표(상품 직접 관련성 판정 및 직접 기사 최대 3개)를 위한 설계다. 현재 `backend/` 구현은 NAVER 검색결과 원문 목록을 후보 카드에 표시하는 부분 구현이며, 기사별 `direct/not_direct/insufficient`, 기간 필터, URL 중복 제거, 직접 기사 선별은 구현되지 않았다. 따라서 V2-A 요구사항 전체 완료로 판정하지 않는다. 공급자 이용 조건 검토에 따른 범위 변경은 별도 승인/변경 이력으로 확정되어야 한다.

## 1. 기준과 작업 경계

| 항목 | 내용 |
|---|---|
| 요구사항 | [V2-A](v2-a-requirements-v2.md) |
| 기능 분해 | [V2-A 기능 분해](v2-a-function-breakdown-v2.md) |
| MVP | [V2-A MVP](v2-a-mvp-plan-v2.md) |
| 구조/API | [V2-A 구조 설계](v2-a-project-structure-v2.md) |
| 작업 모드 | 구현 작업 순서를 기록하는 문서. 이번 사용자 요청은 문서 산출물이므로 코드/API/DB/외부 호출은 만들거나 실행하지 않음 |
| 시행 규칙 | 실제 구현 요청이 들어오면 한 번에 하나의 `V2A-F-*`만 대상으로 하고 git status/파일을 재확인한다. |

## 2. 사전 차단 조건

다음 계약이 승인·검증되기 전 실시간 통합을 활성화하지 않는다: 뉴스 공급자 공식 명세·권한·요금/쿼터·기사 이용권, Decisions API 권한·질문/선택지/응답 JSON·한도, 검색기간/페이지/건수·timeout/retry 예산, 보관/삭제 기간, 실제 V1 결과 조회 계약. 확인이 끝나지 않은 동안에는 고정자료만 사용할 수 있고 화면에는 fixture/시뮬레이션임을 명시한다. 이 상태를 실제 기사 추천으로 표시하지 않는다.

## 3. 기능별 구현 작업표

| 순서 | F-ID | 구현 단위 | 입력 → 출력 | 성공 완료 기준 | 실패/복구 | T-ID |
|---|---|---|---|---|---|---|
| 1 | V2A-F-01 | V1 결과 계약 adapter | V1 result ID → 읽기 전용 candidate refs | 후보 ID/official name/rank/score/as_of/version이 동일하게 전달 | 결과 없음/만료는 명시 중단; 기존 화면 유지 | T-21 |
| 2 | V2A-F-02 | 상품명·검색어 구성 | candidate ID/name → search query/evidence | 브랜드·숫자·인버스 등 핵심 식별 표현이 보존되고 공식 목록 근거가 연결 | 공식명 미확인 후보는 검색 0회, 상태 기록 | T-22 |
| 3 | V2A-F-04 | 기사 입력 정규화 | provider fixture → 유효 기사·제외 사유 | 날짜 유효/기간/URL dedup 결과가 결정적 | 레코드 오류는 건별 격리, 구조 오류는 후보 실패 | T-24 |
| 4 | V2A-F-09 | provenance contract | article + text sent → evidence/provenance | 제목/요약/본문 중 실제 전송 범위와 출처·시점 저장 | 출처/시점 불명은 기사 승격 금지 | T-29 |
| 5 | V2A-F-05 | 단건 Decisions adapter | candidate + one article → raw response | 하나의 요청에 후보 하나/기사 하나, 승인된 질문 ID·선택지 고정 | timeout/거부/빈 응답 분리 | T-25 |
| 6 | V2A-F-06 | 응답 검증기 | raw response + exact input → validated decision | 질문/유형/라벨/후보 ID/기사 ID, 근거 입력 대조 통과 | 스키마/ID/evidence 오류는 실패·기사 미표시 | T-26 |
| 7 | V2A-F-03 | 승인 뉴스 검색 adapter | query + approved search config → results and counters | 기간·정렬·페이지·호출·검색 수 재현 기록 | quota/timeout는 검색 실패; retry 한도 초과 종료 | T-23 |
| 8 | V2A-F-07 | 직접 기사 선택기 | validated direct list → display list | 직접 기사만 최대 3개, 제목/날짜/출처 링크/근거 모두 유효 | 필드 누락 기사는 제외; 성공 기사는 유지 | T-27 |
| 9 | V2A-F-08 | 상태 reducer | 단계 결과 → candidate/run status | 정상 0건/부족/실패/부분 판정 모두 분리 | 우선순위 규칙으로 실패 감춤 금지 | T-28 |
| 10 | V2A-F-10~11 | 예산·저장·후속 계약 | 승인 limits + result → safe persisted contract | 비밀정보 노출 없고 안정 ID/버전/카운터 있음 | 정책 미승인은 provider 차단 | T-30,T-31 |
| 11 | V2A-F-12 | 화면 연동·V1 보호 | V1 card + V2A result → combined view | V1 score/rank 변화 없이 뉴스 별도 패널 표시 | V2A 장애에도 원 V1 결과 노출 | T-32 |

## 4. API 계약 초안

공식 제공자/현재 ETF 앱 endpoint가 확인되지 않아 아래는 내부 API **제안**이다. 필드·HTTP 상태는 기존 FastAPI 오류 처리와 맞춰 승인 후 고정한다.

### 요청 후보

```json
{
  "v1_result_id": "v1-result-id",
  "candidate_ids": ["069500", "123450"]
}
```

사용자 입력은 기존 산업·테마와 투자성향뿐이다. 새 투자 입력을 추가하지 않는다. Backend는 `candidate_ids`가 해당 V1 실행에 실제 포함됐는지 다시 검사한다.

### 응답 후보

```json
{
  "run_id": "news-run-id",
  "v1_result_id": "v1-result-id",
  "status": "partial",
  "candidates": [
    {
      "candidate_id": "069500",
      "status": "completed",
      "counts": {"searched": 8, "validated": 6, "judged": 6, "direct": 2, "displayed": 2},
      "articles": [
        {"article_id":"article-id","title":"...","published_at":"2026-01-01T09:00:00+09:00","source":"...","url":"https://...","label":"direct","evidence":"...","text_scope":"title+search_summary"}
      ]
    }
  ]
}
```

예시는 schema/실제 결과가 아니라 계약 설명이다. 외부 API에 보내지 않았다. 기사 배열은 검증된 direct만 포함하며 표시 최대 3, searched/judged 전체 수와 구분한다.

### 내부 오류 매핑 후보

| 상황 | 내부 상태 | HTTP 경계 제안 | 화면 문구 원칙 |
|---|---|---|---|
| 입력/V1 참조 누락 | invalid_request / source_result_missing | 422 / 404 | 누락 후보 필드와 다시 실행 안내 |
| 검색 정상 0건 | no_search_results | 200 결과 상태 | 검색 조건·기준일에서 결과 없음 |
| 검색은 됐으나 direct 없음 | no_direct_articles | 200 결과 상태 | 상품 직접 기사 확인 안 됨, 위험 없음 의미 아님 |
| provider timeout/한도 | search_failed | 200 부분 결과 또는 502 전체 불가 제안 | 조회 실패, 성공 후보 기사 유지 |
| 모델 `insufficient` | insufficient_data | 200 결과 상태 | 근거 부족, 기사 미노출 |
| invalid model schema/evidence | judgment_failed | 200 partial 또는 502 정책 승인 필요 | 판정 실패, 기사 미노출 |
| 예상치 못한 app 오류 | internal_error | 500 | 내부 경로/키/exception 비노출 |

## 5. 구현 후 검증 산출물 계획

`templates/test-scenario-template.md` 형식으로 T-21~32를 구성한다. 자동/수동, 고정 fixture, 기대/실제 결과, 통과/실패/미실행을 기록한다. 실제 모델 평가와 provider 통신은 별개 결과다. 본 계획서 작성 시 테스트 파일 생성/실행은 하지 않았다.

## 6. 배포·운영 가드 계획

- 외부 API key는 Backend secret 설정, 코드·브라우저·응답·로그 출력 금지.
- 연결 전 provider별 요청 예산, timeout, retry max, 동시 요청, 사용자 재요청 중복 방지 정책 승인.
- 화면 표시 상한 3은 검색/호출 상한을 대신하지 않는다.
- 기준일은 기사 발행시각과 V1 기준일을 분리. 과거 재현에 기준 시점 후 자료를 포함하지 않는다.
- retry로 같은 후보-기사 판정을 두 번 저장하지 않도록 run/job/article 식별자를 사용한다.
- 개인정보는 전달하지 않는다. 원문 보관·저장은 이용권한/보관기간 승인 전 비활성화한다.

## 7. 단계 판정

- 판정: **확인 필요**. 구현 순서, endpoint 후보, 오류 경계, T-ID 계획이 있으나 외부 provider/Decisions API와 실제 ETF 화면 연결은 미검증이다.
- 문서 검토: 구현 전 검토 가능. 실행 검증: **미실행**(코드 변경·테스트·API 호출 없음).
- 구현 시작 조건: 사전 차단 조건을 모두 확인하고 한 개 F-ID와 대응 T-ID를 명시한 별도 구현 요청.

## 별도 webapp 상태 화면 작업 기록 (2026-11-29)

아래 항목은 ETF Lens V1 앱이 아니라 별도 `webapp/` 상태 화면의 변경 기록이다. ETF V1 코드는 `backend/` 및 `frontend/`에 존재한다.

- 초기 ETF 진입 화면(`/etf`), 처리 상태 API(`/api/etf/status`), 환경 키 유무(값 제외) 표시와 V1/V2-A/V2-B 요청 fail-closed 응답을 추가했다.
- `webapp/.env.example`과 개인용 `webapp/.env`에 키 자리표시자를 만들었다. 현재 `.env` 값은 비어 있으며 키 값은 화면/API에 반환하지 않는다.
- 뉴스 제공자/Decisions API adapter, V1 결과 조회·계산, 기사 검색·판정·선별은 **미구현**이며 T-21~32는 미실행이다. 실제 기사/추천 결과는 만들지 않는다.

## ETF Lens V2-A 구현 기록 (2026-11-29)

- V1 `RecommendationRepository.get_readonly()`을 추가해 기존 DB만 읽도록 하고, 결과 내 ETF 코드와 공식명을 확인한 뒤 후보별 GET 뉴스 경로에서 NAVER API HUB 검색을 수행하도록 연결했다. 뉴스 요청만으로 DB 파일/테이블을 만들지 않는다.
- NAVER API HUB endpoint와 Client ID/Secret 헤더, 최대 3개·날짜순 조회, timeout, 키 미설정/인증/한도/연결/잘못된 응답 오류 처리를 구현했다.
- 검색결과는 DB에 저장하지 않으며 AI로 보내지 않는다. UI는 네이버 검색결과 표시, 발행시각, 원문/NAVER 링크와 빈 결과/오류 상태를 카드에 표시한다. V1 카드 데이터를 수정하지 않는다.
- `backend/.env.example`에 키 이름만 추가했다. 실제 자격증명은 입력·검증하지 않았다.
- 테스트 스위트/뉴스 실 API는 실행하지 않았다. Backend는 `127.0.0.1:8001`, 정적 Frontend는 `127.0.0.1:5500`에서 실행 중이며 `/health`와 화면 GET은 HTTP 200을 확인했다. 이 확인은 T-21~32 뉴스 기능 검증으로 세지 않는다. 상세 상태는 [`v2-a-test-scenarios-v2.md`](v2-a-test-scenarios-v2.md)에 기록한다.
- 다음: 사용자가 NAVER API HUB Client ID/Secret을 로컬 `backend/.env`에 설정하고, V1 KRX 실행 자격증명 및 생성된 결과 ID가 있으면 뉴스 endpoint를 실호출 검증한다.
