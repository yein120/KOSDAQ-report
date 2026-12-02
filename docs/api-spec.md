# 프로젝트 관리 도구 API 명세

## 1. API 개요

| 항목 | 내용 |
| --- | --- |
| API 이름 | 프로젝트 관리 도구 REST API |
| 기능 설명 | 프로젝트/task 생성·조회·수정, 일정 위험 및 충돌 경고, 프로젝트 진행 집계 |
| Method | GET, POST, PATCH |
| Endpoint | `/api/v1/...` |
| 성공 상태 코드 | 조회·수정 200, 생성 201 |
| 실패 상태 코드 | 입력 422, 미존재 404, 저장소 오류 500 |

## 2. Endpoint 목록

| Method | Endpoint | 설명 | 추적 |
| --- | --- | --- | --- |
| `GET` | `/health` | 서버 상태 확인 | F-01 |
| `POST` | `/api/v1/projects` | 프로젝트 생성 | R-01, F-02 |
| `GET` | `/api/v1/projects` | 프로젝트 목록 | R-01, F-03 |
| `GET` | `/api/v1/projects/{project_id}/tasks` | 프로젝트 task 목록 | R-02, F-05 |
| `POST` | `/api/v1/projects/{project_id}/tasks` | task 생성 및 담당자 충돌 경고 | R-02/R-03/R-05, F-04/F-09/F-10 |
| `PATCH` | `/api/v1/tasks/{task_id}` | task 필드 일부 수정 | R-02/R-03, F-06 |
| `GET` | `/api/v1/projects/{project_id}/schedule?as_of=YYYY-MM-DD` | 일정과 위험 분류 | R-04, F-07/F-08 |
| `GET` | `/api/v1/dashboard?as_of=YYYY-MM-DD` | 전체 및 프로젝트별 요약 | R-06/R-08, F-11~F-13 |
| `GET` | `/api/v1/projects/{project_id}/summary?as_of=YYYY-MM-DD` | 프로젝트별 요약 | R-06/R-08, F-12/F-14 |

## 3. Request / Response 예시

### 프로젝트 생성

Request:

```json
{"name":"웹사이트 개편","description":"서비스 소개 페이지 개선"}
```

Response `201`:

```json
{"id":1,"name":"웹사이트 개편","description":"서비스 소개 페이지 개선","created_at":"2026-11-07T05:00:00+00:00","updated_at":"2026-11-07T05:00:00+00:00"}
```

### task 생성

Request:

```json
{
  "title":"기획 초안",
  "description":null,
  "assignee":"민지",
  "start_date":"2026-11-07",
  "due_date":"2026-11-10",
  "priority":"Must",
  "status":"in_progress"
}
```

Response `201`:

```json
{
  "task":{"id":1,"project_id":1,"title":"기획 초안","description":null,"assignee":"민지","start_date":"2026-11-07","due_date":"2026-11-10","priority":"Must","status":"in_progress","completed_at":null,"created_at":"2026-11-07T05:00:00+00:00","updated_at":"2026-11-07T05:00:00+00:00"},
  "warnings":[]
}
```

같은 담당자의 기존 미완료 작업과 겹치면 `warnings`에 기존 task ID, 이름, 겹친 날짜 구간이 담기며 저장은 계속됩니다.

### 공통 오류 응답

```json
{
  "error": {
    "code":"VALIDATION_ERROR",
    "message":"입력값을 확인해 주세요.",
    "field_errors":{"start_date":"start_date는 due_date보다 늦을 수 없습니다."}
  }
}
```

| 상황 | 상태 코드 | code |
| --- | --- | --- |
| 필수 입력, 날짜, enum 오류 | 422 | `VALIDATION_ERROR` |
| 프로젝트/task 미존재 | 404 | `PROJECT_NOT_FOUND` / `TASK_NOT_FOUND` |
| SQLite 저장/조회 오류 | 500 | `STORAGE_ERROR` |
| 예상하지 못한 서버 오류 | 500 | `INTERNAL_ERROR` |

## 4. 필드 계약

| 필드 | 타입 | 필수 | 규칙 |
| --- | --- | --- | --- |
| project.name | string | 예 | 공백 제거 후 1~200자 |
| project.description | string/null | 아니오 | 최대 2,000자 |
| task.title | string | 예 | 공백 제거 후 1~200자 |
| task.description | string/null | 아니오 | 최대 4,000자 |
| task.assignee | string/null | 아니오 | 최대 120자, 자유 입력 |
| task.start_date / due_date | ISO date | 예 | 시작일 ≤ 마감일 |
| task.priority | enum | 예 | `Must`, `Should`, `Could`, `Won't` |
| task.status | enum | 생성 시 아니오 | `todo`, `in_progress`, `done`; 기본 `todo` |
| as_of | ISO date | 아니오 | 미입력 시 서버의 오늘 날짜 |

## 5. Swagger 확인

- Swagger URL: `http://127.0.0.1:8000/docs`
- 같은 프로젝트에서 두 개의 같은 담당자 task에 겹치는 날짜를 입력합니다.
- 두 번째 성공 응답의 `warnings`에서 첫 task와 날짜 겹침을 확인합니다.
- 날짜 역전 입력은 422, 존재하지 않는 프로젝트는 404를 기대합니다.
- 기준 날짜를 `as_of`로 고정하면 일정 위험과 대시보드 응답을 재현할 수 있습니다.

## 6. 관련 파일

| 역할 | 파일 |
| --- | --- |
| 앱/오류 처리 | `webapp/app/main.py`, `webapp/app/api/errors.py` |
| Router | `webapp/app/api/routes/` |
| Schema | `webapp/app/api/schemas/` |
| Service | `webapp/app/services/` |
| SQLite Repository | `webapp/app/repositories/` |
| DB | `webapp/app/db/` |

## 7. 단계 판정 및 검증 기록

- 판정: **보완 필요**
- 근거: API 계약과 라우터·스키마·서비스·저장소 계층을 구현했다. 사용자 응답에서 내부 예외 상세를 숨기고, SQLite 오류를 일반적인 저장소 오류로 변환한다.
- 자동 테스트: 추가·실행하지 않음.
- 수동 시나리오: 문서화했으나 실제 실행은 미실행.
- 남은 항목: 미정 업무 정책을 담당자와 확정하고, 로컬 의존성 설치 후 T-MVP-01~06을 실제 확인한다.
- 다음 권장 작업: 사용자/강사와 정책 확인 후 수동 시나리오를 수행하고 결과를 기록한다.
