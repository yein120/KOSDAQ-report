# 국내주식 ETF 후보 서비스 및 프로젝트 관리 도구

FastAPI, Jinja2, SQLite 기반 로컬 웹앱입니다. 기본 주소는 ETF 서비스 화면으로 연결되고, 기존 프로젝트 관리 앱도 별도 경로로 유지합니다.

## 실행

Python 3.10 이상을 준비한 뒤 PowerShell에서 실행합니다.

```powershell
cd webapp
py -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

`uvicorn[standard]`의 선택 패키지는 이 앱에서 사용하지 않으므로 기본 Uvicorn만 설치합니다. Python 3.15 환경에서도 별도 C++ 빌드 도구 없이 설치할 수 있습니다.

웹 앱은 `http://127.0.0.1:8000` 또는 `/etf`, Swagger 문서는 `http://127.0.0.1:8000/docs`입니다. 프로젝트 관리 앱의 대시보드는 `/workspace`, 프로젝트·작업·일정은 기존 경로에서 열 수 있습니다. 프로젝트 관리 SQLite 파일은 첫 실행 시 `webapp/data/project_manager.db`에 생성됩니다.

ETF 연결 상태 화면은 `GET /api/etf/status`를 사용합니다. 현재 KRX/뉴스/기업 자료 연결과 V1 추천 계산기가 구현되지 않아 추천 및 V2 분석 요청은 서버에서 차단됩니다. 준비되지 않은 데이터를 실제 추천으로 표시하지 않습니다.

API 키는 브라우저에 입력하지 않습니다. `webapp/.env.example`의 이름을 참고해 개인 개발용 `webapp/.env`에 값을 입력하고 서버를 다시 시작합니다. status API와 화면은 키 값 대신 설정 여부만 표시합니다. 키 입력만으로 외부 API가 연동되거나 추천이 활성화되지는 않습니다. 실제 provider 명세·권한·요금·이용조건 검증과 연동 구현이 선행되어야 합니다.

## API 명세

공통 오류 응답은 `{ "error": { "code": "...", "message": "...", "field_errors": {} } }`입니다. 요청 형식 오류는 422, 찾을 수 없는 리소스는 404, 저장소 오류는 500입니다.

| Method | Endpoint | 설명 | 성공 |
|---|---|---|---|
| `GET` | `/health` | 서버 상태 | 200 |
| `POST` | `/api/v1/projects` | 프로젝트 생성 | 201 |
| `GET` | `/api/v1/projects` | 프로젝트 목록 | 200 |
| `GET` | `/api/v1/projects/{project_id}/tasks` | 프로젝트 task 목록 | 200 |
| `POST` | `/api/v1/projects/{project_id}/tasks` | task 생성 및 충돌 경고 | 201 |
| `PATCH` | `/api/v1/tasks/{task_id}` | task 일부 수정 | 200 |
| `GET` | `/api/v1/projects/{project_id}/schedule?as_of=YYYY-MM-DD` | 일정 위험 분류 | 200 |
| `GET` | `/api/v1/dashboard?as_of=YYYY-MM-DD` | 전체/프로젝트별 집계 | 200 |
| `GET` | `/api/v1/projects/{project_id}/summary?as_of=YYYY-MM-DD` | 단일 프로젝트 집계 | 200 |

프로젝트 생성 입력 예:

```json
{"name":"웹사이트 개편","description":"서비스 소개 페이지 개선"}
```

task 생성 입력 예:

```json
{
  "title":"기획 초안",
  "assignee":"민지",
  "start_date":"2026-11-07",
  "due_date":"2026-11-10",
  "priority":"Must",
  "status":"in_progress"
}
```

성공 결과에는 저장된 `task`와 `warnings` 배열이 포함됩니다. 충돌은 담당자 이름(대소문자 무시)이 같고 기간의 양 끝 날짜가 겹칠 때 알리며, MVP 제안에 따라 저장은 허용합니다. 완료된 기존 task는 충돌 비교에서 제외합니다.

## 모듈과 역할

```text
브라우저 → templates/static JS → api/routes → api/schemas → services → repositories → db/SQLite
```

- `main.py`: FastAPI 앱, 시작 시 DB 초기화, 공통 오류 응답, 정적 파일과 라우터 연결
- `api/routes/pages.py`: 대시보드·프로젝트·작업·일정 HTML 경로
- `api/routes/`: JSON API URL·HTTP 상태 코드·요청/응답 연결
- `api/schemas/`: Pydantic 입력/출력 형식, 날짜·enum 검증
- `services/`: 프로젝트 존재 검사, 충돌·위험 분류, 집계 등 업무 규칙
- `repositories/`: SQLite SQL 실행 및 행 변환
- `db/`: 연결 수명, 외래 키, 테이블/인덱스 준비
- `core/config.py`: SQLite 파일 경로 설정
- `templates/`: 공통 프레임과 각 화면의 HTML 구조
- `static/css/app.css`: 반응형 레이아웃, 색상·상태 표현
- `static/js/app.js`: API 호출, 목록 렌더링, 폼 제출·수정, 알림 표시

기존 저장소의 루트 `templates/`는 수업용 산출물 양식입니다. 웹 화면 템플릿은 앱 전용 `webapp/app/templates/`에 둡니다.

## 화면에서 확인하는 방법

1. `/projects`에서 프로젝트를 생성한 뒤 프로젝트 카드에서 `작업 보기`를 선택합니다.
2. `/tasks`에서 제목·담당자·기간·우선순위·상태를 입력해 작업을 추가합니다. 같은 담당자의 기간이 겹치면 저장 후 경고가 표시됩니다.
3. 작업 목록에서 `수정` 또는 `완료`를 눌러 상태를 바꿉니다. 마감일 역전 등 잘못된 입력은 오류 알림으로 안내됩니다.
4. `/schedule`에서 프로젝트를 선택하면 작업 기간과 지연·임박·진행 상태를 색상과 텍스트로 확인합니다.
5. `/` 대시보드에서 전체·프로젝트별 진행률, 완료율, 지연 및 임박 목록을 확인합니다.
6. 서버 재시작 후 브라우저를 새로 열어 입력 데이터가 유지되는지 확인합니다.

고정 기준일을 사용해 API 응답을 재현하려면 Swagger의 `as_of=YYYY-MM-DD`를 사용합니다. UI는 오늘 날짜를 기준으로 요청합니다.

## 정책 가정과 확인 필요

- 상태는 MVP 제안값 `todo`, `in_progress`, `done`으로 제한했습니다. `done`으로 변경하면 완료일을 오늘(UTC)로 기록하고, 다른 상태로 돌아가면 완료일을 지웁니다.
- 진행률은 `(in_progress + done) / 전체 task`, 완료율은 `done / 전체 task`입니다. 빈 프로젝트는 0%입니다.
- 임박은 미완료 task의 마감일까지 달력일 기준 0~3일이며 상태 우선순위는 지연 → 임박 → 진행 → 일반입니다.
- 담당자 필수 여부, 완료 task 충돌 제외, 완료일 재개 규칙, 비율 공식, 상태 우선순위는 문서상 미확정 정책을 MVP 계획서 제안값으로 임시 적용했습니다. 정책 확정 시 영향받는 코드는 `task_service.py`, `schedule_service.py`, `dashboard_service.py`입니다.
- 삭제, 댓글/활동 이력, 인증, 외부 알림은 MVP 범위에 포함하지 않았습니다.

## 검증 기록

- 자동 테스트: 작성·실행하지 않음.
- 수동 확인 절차: 위 화면 흐름 제공. 실제 실행 결과는 아직 기록되지 않았습니다.
- 판정: **보완 필요** — API와 프론트엔드 파일 및 실행 안내 작성 완료. 의존성 설치와 브라우저 시나리오를 실행하지 않아 실행·화면 검증은 미완료이며 정책 가정도 확인이 필요합니다.

## 설치 오류 해결

- `Microsoft Visual C++ 14.0 or greater is required`가 `pyyaml` 설치 중 발생하면 `requirements.txt`가 최신인지 확인하고 아래 명령을 다시 실행합니다. 이 앱은 PyYAML을 사용하지 않습니다.

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```
