# 기능 분해 — ETF Lens 뉴스 보강 V2-A

- 요구사항 기준: [`v2-a-requirements-v2.md`](v2-a-requirements-v2.md)
- V1 코드 기준: `backend/app/api/routes/recommendations.py`, `backend/app/repositories/recommendation_repository.py`, `frontend/app.js`
- 판정: **통과(기능 계약)**. 네이버 검색 결과 직접 표시 방식으로 R-21~32를 추적한다. API HUB 키/계정 상태와 실제 응답은 확인 필요다.
- 실행 검증: 계획 문서 단계, 미실행.

## 기능표

| F-ID | 기능 | 입력 | 처리 | 출력 | R/T-ID | 우선순위 |
|---|---|---|---|---|---|---|
| V2A-F-01 | V1 결과 읽기 | `result_id` | 기존 repository에서 결과를 읽고 완료 상태를 확인 | 읽기 전용 V1 결과 | R-21/T-21 | 높음 |
| V2A-F-02 | 후보 공식명 검증 | V1 후보, `etf_code` | 해당 결과의 후보와 일치하는지 확인; V1 `official_name` 사용 | 공식명·순위·점수·기준일 | R-22/T-22 | 높음 |
| V2A-F-03 | 네이버 뉴스 검색 | 공식명, 설정된 인증값 | API HUB에 `query`, `display=3`, `sort=date`, `format=json`으로 단일 GET | 원 제공 순서의 검색 결과와 메타데이터 | R-23/T-23 | 높음 |
| V2A-F-04 | API 응답 검증 | HTTP 응답 | JSON 구조, 필수 필드, URL 스킴 검증; 에러 키/본문은 노출 금지 | 검증된 응답 또는 명시적 오류 | R-24/T-24 | 높음 |
| V2A-F-05 | 결과 표시 | 검색 결과 | 제목/설명/발행시각 텍스트와 링크를 안전하게 렌더링; 검색 결과를 요약/재정렬하지 않음 | 네이버 검색결과 표시, 출처 링크 | R-25~27/T-25~27 | 높음 |
| V2A-F-06 | 상태 및 장애 격리 | V1 결과와 뉴스 요청 결과 | 성공/0건/키 없음/외부 오류/형식 오류 구분; 뉴스 실패 시 후보 카드 유지 | 뉴스 상태, V1 변동 없음 | R-28~32/T-28~32 | 높음 |

## API 계약 후보

| Endpoint | 요청 | 정상 응답 | 오류 |
|---|---|---|---|
| `GET /api/v1/recommendations/{result_id}/candidates/{etf_code}/news` | 경로 식별자만. 검색어를 직접 받지 않음 | `result_id`, `etf_code`, `official_name`, `status`, `provider`, `last_build_date`, `received_at`, `total`, `items[]` | 404 결과/후보 없음, 503 키 없음, 502 공급자/응답 오류 |

`items`는 API HUB 응답의 `title`, `originallink`, `link`, `description`, `pubDate`를 보존한다. 사용자 입력을 매개변수로 받지 않아 V1 공식명 밖의 임의 검색을 방지한다. V1 result repository의 기존 저장 방식과 GET 경로를 재사용한다. V2 뉴스 데이터를 새 테이블에 저장하지 않는다.

## 상세 계약·실패 흐름

| 기능 | 선행/후행 | 실패와 사용자 안내 | 고정 시나리오 / T-ID |
|---|---|---|---|
| F-01 | 시작 → F-02 | 결과 ID를 찾지 못함: 결과 다시 생성 안내 | 알 수 없는 ID → 404 / T-21 |
| F-02 | F-01 → F-03 | 해당 ETF 코드가 결과에 없음: 후보 불일치 안내; provider 미호출 | 다른 후보 코드 → 404 / T-22 |
| F-03 | F-02 → F-04 | Client ID/Secret 미설정이면 외부 호출하지 않고 설정 안내; HTTP timeout/429/4xx/5xx는 일반화된 API 오류 | 키 없음/429/timeout, 요청 `display=3` 검증 / T-23 |
| F-04 | F-03 → F-05 | 잘못된 JSON·필수 결과 필드 누락·무효 URL은 안전하게 실패 | 유효/빈/잘못된 구조 응답 / T-24 |
| F-05 | F-04 → 사용자 | 기사 순서·텍스트 그대로 표시; 제목/설명 HTML은 허용 태그만 안전한 DOM 노드로 표현 | XSS 문자열이 실행되지 않고 provider 텍스트 보존 / T-25~27 |
| F-06 | 병렬 | 뉴스 API 실패해도 기존 V1 결과와 후보 카드는 유지 | V1 스냅샷 전후 동일 / T-28~32 |

## 역할 구분

| 종류 | MVP 기능 |
|---|---|
| API/Backend | V1 결과·후보 코드 확인, NAVER API HUB 호출, 응답 검증, 오류 매핑 |
| UI | 후보별 뉴스 요청, 로딩/빈 결과/오류 표시, 결과 출처·링크 표시 |
| AI Agent/LLM | 없음. 네이버 검색 데이터는 AI로 보내지 않는다. |
| DB | 기존 V1 결과만 읽는다. V2 뉴스 결과는 저장하지 않는다. |

## 확인 필요와 다음 단계

| 항목 | 확인 방법 | 영향 |
|---|---|---|
| NAVER API HUB 인증 키·뉴스 검색 활성화 | 사용자 계정/콘솔 설정. 키 값은 채팅에 붙이지 않고 `backend/.env`에 설정 | 실 API 조회 가능 여부 |
| V1 성공 결과 저장소의 실제 자료 | 기존 V1 실행 후 결과 ID로 UI 연결 | 종단 간 뉴스 조회 |
| 실제 계정 호출 한도·요금 | API HUB 콘솔 확인 | 시연 호출 제한 |

다음 단계는 MVP 설계다. R-21~32와 T-21~32는 번호를 보존한다. V2-B 문서는 이번 V2-A 변경 범위가 아니므로 수정하지 않는다.
