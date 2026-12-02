# 프로젝트 구조 설계서

## 1. 기준과 범위

| 항목 | 내용 |
| --- | --- |
| 기준 요구사항 | [requirements.md](requirements.md), R-01~R-09 |
| 기준 기능표 | [function-breakdown.md](function-breakdown.md), F-01~F-18 |
| 기준 MVP | [mvp-plan.md](mvp-plan.md), 단일 사용자 웹 앱·SQLite·프로젝트/task 입력·일정/대시보드 결과 |
| 기존 구조 | 루트에 수업용 `agents/`, `docs/`, `prompts/`, `templates/`, `scripts/`, `config/`만 있음. 기존 서비스 소스, `README.md`, `.gitignore`, 프론트엔드 또는 백엔드 앱 없음. |
| 구현 상태 | `webapp/`에 FastAPI + SQLite 백엔드와 Jinja2/JavaScript 프론트엔드를 구현함. |

### 기술 방향

MVP는 로그인 없는 로컬 웹서비스이며 고급 상호작용보다 입력 폼과 결과 확인이 중심이다. 한 프로세스에서 화면과 JSON API를 함께 제공하는 **FastAPI + Jinja2 템플릿 + 정적 CSS/소량 JavaScript + SQLite**를 추천한다. 프론트엔드 빌드 도구를 따로 관리하지 않아 초기 구조가 단순하고, 동일한 API·도메인 로직을 사용할 수 있다.

| 선택지 | 장점 | 비용/제약 |
| --- | --- | --- |
| FastAPI + Jinja2 (추천) | 한 앱에서 페이지와 API를 제공, 별도 프론트엔드 빌드/개발 서버 불필요, Python·SQLite로 단순 시작 | 브라우저 상호작용이 크게 늘면 UI 코드가 복잡해질 수 있음 |
| FastAPI + React | UI 상태 관리와 상호작용을 명확히 분리, 향후 확장에 유리 | 프론트엔드 의존성·빌드·API 연결 설정이 추가되어 MVP 범위가 커짐 |

구현은 권장안인 FastAPI와 Python 기본 `sqlite3`를 사용한다. `webapp/requirements.txt`는 호환 버전 범위로 관리한다. 별도 ORM은 추가하지 않는다. AI/Agent·벡터 저장소·인증 모듈은 요구사항에 없어 두지 않았다.

## 2. 기능과 모듈

| F-ID / R-ID | 모듈·파일 | 책임 | 의존성 | T-ID |
| --- | --- | --- | --- | --- |
| F-01 / R-09 | `webapp/app/db/connection.py`, `schema.sql` | SQLite 연결, 외래 키 활성화, 테이블 준비 | 설정, 로컬 파일 시스템 | T-MVP-01 |
| F-02~F-03 / R-01 | `api/routes/projects.py`, `services/project_service.py`, `repositories/project_repository.py`, `templates/projects.html` | 프로젝트 입력·검증·생성·목록·선택 | DB, 프로젝트 스키마 | T-MVP-02 |
| F-04~F-06 / R-02~R-03 | `api/routes/tasks.py`, `services/task_service.py`, `repositories/task_repository.py`, `templates/tasks.html` | task 입력·조회·수정·상태 갱신, 필드·날짜 검증 | 프로젝트 존재, DB | T-MVP-02 |
| F-07~F-08 / R-04 | `api/routes/schedule.py`, `services/schedule_service.py`, `templates/schedule.html`, `static/css/app.css` | 일정 출력, 위험/상태 분류, 지연·임박·진행 색상 및 텍스트 | task 조회, 상태 정책 | T-MVP-03 |
| F-09~F-10 / R-05 | `services/schedule_service.py`, `api/schemas/tasks.py`, task 입력 화면 | 같은 담당자 기간 겹침 확인, 경고 정보를 저장 응답에 포함 | task 입력, task 조회 | T-MVP-04 |
| F-11~F-14 / R-06, R-08 | `api/routes/dashboard.py`, `services/dashboard_service.py`, `templates/dashboard.html` | 전체/프로젝트별 건수, 비율, 지연·임박 목록 요약 | 프로젝트·task repository, 일정 분류 | T-MVP-05 |
| F-17 / R-01~R-03, R-09 | `api/errors.py`, `templates/error.html`, 공통 폼 컴포넌트 | 오류를 안전하고 사용자 이해 가능한 형태로 표현 | 라우터·서비스 예외 | T-MVP-06 |
| 문서 / MVP 완료 기준 | `webapp/README.md` | 환경 준비·실행·사용·수동 확인 안내 | 합의된 기술 스택과 실행 명령 | T-MVP-01~06 |

MVP에서 제외한 F-15/F-16(댓글·활동 기록), F-18(외부 알림·내보내기), 로그인·실시간 채팅은 구조 파일로 만들지 않는다. 기존 수업 키트의 `docs/requirements.md` 등 문서는 유지하고, 앱 소스는 별도 `webapp/` 아래에 둘 것을 제안한다.

## 3. 폴더와 파일 구조

아래 구조는 전체 설계안이다. 현재 백엔드와 프론트엔드의 MVP 핵심 파일을 `webapp/`에 구현했고, 로그인·댓글/활동·외부 알림 등 제외 기능은 생성하지 않았다.

```text
project-manager/                 # 현재 수업 키트 저장소
├── AGENTS.md                    # 프로젝트 공통 작업 규칙
├── agents/                      # 수업 Skill 라우팅 자료
├── docs/
│   ├── requirements.md          # R-ID 및 수용 기준
│   ├── function-breakdown.md    # F-ID 및 기능 계약
│   ├── mvp-plan.md              # 첫 버전 범위·T-MVP 기준
│   └── project-structure.md     # 본 설계 문서
├── prompts/                     # 단계별 사용자 프롬프트 자료
├── templates/                   # 수업 산출물 템플릿
├── scripts/                     # 수업 키트 점검 스크립트
├── config/                      # 설명용 설정/설치 자료
└── webapp/                      # 이후 만들 프로젝트 관리 웹서비스
    ├── README.md                # 앱 설치·실행·입력 예시·확인 방법
    ├── .gitignore               # 가상환경, 캐시, 실제 DB 파일 제외
    ├── .env.example             # 비밀값 없음; 비필수 앱 설정 이름만 제공
    ├── requirements.txt         # 합의된 MVP 최소 패키지와 버전 정책
    ├── data/                    # 로컬 SQLite 파일 위치(런타임 생성)
    └── app/
        ├── main.py              # 앱 생성, 라우터/템플릿/정적 파일 연결, 시작 시 DB 준비
        ├── core/
        │   └── config.py        # APP_ENV, DATABASE_PATH 등 설정 읽기
        ├── db/
        │   ├── connection.py    # sqlite3 연결 생성/닫기, 트랜잭션 경계
        │   └── schema.sql       # projects/tasks 테이블 및 제약
        ├── models/
        │   ├── project.py       # 프로젝트 도메인 데이터 타입
        │   └── task.py          # task, MoSCoW, 상태 데이터 타입
        ├── api/
        │   ├── errors.py        # 공통 오류 코드와 HTTP 응답 변환
        │   ├── schemas/
        │   │   ├── projects.py  # 프로젝트 요청/응답 형식
        │   │   ├── tasks.py     # task 요청/응답, 상태·우선순위 형식
        │   │   └── dashboard.py # 집계/일정 응답 형식
        │   └── routes/
        │       ├── pages.py     # HTML 화면 경로: 대시보드·프로젝트·일정
        │       ├── projects.py  # /api/v1/projects
        │       ├── tasks.py     # /api/v1/projects/{id}/tasks, /api/v1/tasks/{id}
        │       ├── schedule.py  # 프로젝트 일정/충돌 조회
        │       └── dashboard.py # 전체·프로젝트별 요약 조회
        ├── repositories/
        │   ├── project_repository.py # 프로젝트 SQL 실행·행 변환
        │   └── task_repository.py    # task SQL 실행·행 변환
        ├── services/
        │   ├── project_service.py    # 프로젝트 입력 규칙과 사용 사례
        │   ├── task_service.py       # task 검증, 저장, 상태/완료일 규칙
        │   ├── schedule_service.py   # 날짜 계산, 상태 분류, 충돌 탐지
        │   └── dashboard_service.py  # 진행률·완료율·요약 집계
        ├── templates/
        │   ├── base.html             # 공통 페이지 틀과 내비게이션
        │   ├── dashboard.html        # 전체 운영 요약
        │   ├── projects.html         # 프로젝트 등록·목록·선택
        │   ├── tasks.html            # 선택 프로젝트의 task 입력·목록
        │   └── schedule.html         # 일정 시각화와 상태 범례
        └── static/
            ├── css/app.css           # 레이아웃, 반응형, 위험 색상과 라벨
            └── js/app.js             # 폼 제출/경고 표시 등 필요한 최소 동작
```

### 파일 책임과 경계

- `routes/`는 HTTP 입력을 받아 스키마로 검증하고 서비스 호출 후 HTTP/HTML 응답을 돌려준다. SQL과 집계 규칙을 직접 넣지 않는다.
- `schemas/`는 입력 필드, 타입, 필수 여부, 허용값과 응답 형식을 정의한다. 날짜 역전 검증은 요청 검증과 서비스에서 일관되게 보장한다.
- `services/`는 프로젝트 존재 여부, 시작일 ≤ 마감일, 충돌 판정, 위험 분류와 집계 같은 업무 규칙을 처리한다.
- `repositories/`만 SQL을 실행하고 DB 행을 도메인 타입으로 변환한다.
- `db/`는 연결·스키마 초기화만 담당한다. `data/`는 런타임 산출물이며 DB 파일은 소스 관리에 포함하지 않는다.
- `templates/`는 화면 구조, `static/`은 표현과 최소 브라우저 상호작용을 담당한다. 화면에서 업무 규칙을 별도로 계산하지 않는다.
- `tests/`는 현재 추가하지 않는다. 구현 단계에서 T-MVP-01~06의 자동/수동 시나리오를 배치할 위치와 범위를 확정한다.

### SQLite 논리 데이터 계약

| 테이블 | 필드 초안 | 제약·관계 | 사용 기능 |
| --- | --- | --- | --- |
| `projects` | `id INTEGER`, `name TEXT`, `description TEXT NULL`, `created_at TEXT`, `updated_at TEXT` | `id` 기본 키, `name` 필수 | 프로젝트 목록·대시보드 |
| `tasks` | `id INTEGER`, `project_id INTEGER`, `title TEXT`, `description TEXT NULL`, `assignee TEXT NULL`, `start_date TEXT`, `due_date TEXT`, `priority TEXT`, `status TEXT`, `completed_at TEXT NULL`, `created_at TEXT`, `updated_at TEXT` | `project_id` → `projects.id`; 제목 필수; priority는 Must/Should/Could/Won't; `start_date <= due_date`; 날짜 저장은 ISO `YYYY-MM-DD` 후보 | 작업·일정·충돌·집계 |

댓글/활동, 사용자 계정, 이메일 수신자 테이블은 MVP에서 제외한다. SQLite 외래 키 검사를 연결마다 켠다. 상태, 완료일, 충돌과 집계 정책은 MVP 계획서 제안값을 백엔드 기본값으로 적용했으며 사용자/강사 확인이 필요하다. DB를 백업·버전 변경하는 전략은 운영 조건 확인 후 결정한다.

## 4. 데이터와 API 계약

아래 JSON 경로는 FastAPI 백엔드에 구현했다. HTML 페이지는 `pages.py`가 제공하고, 화면의 JavaScript는 아래 API 계약을 호출한다. 상세 요청·응답 예시는 [API 명세](api-spec.md)를 참고한다.

| 호출자 → 수신자 | 입력 필드·타입 | 출력 필드·타입 | 실패 코드·응답 | 계약 문서 |
| --- | --- | --- | --- | --- |
| 브라우저 → `POST /api/v1/projects` | `name: string` 필수, `description: string|null` | `project: {id, name, description, created_at}` | `422 VALIDATION_ERROR`, `500 STORAGE_ERROR` | R-01, F-02, T-MVP-02 |
| 브라우저 → `GET /api/v1/projects` | 없음 | `projects: Project[]` | `500 STORAGE_ERROR` | R-01, F-03, T-MVP-02 |
| 브라우저 → `GET /api/v1/projects/{project_id}/tasks` | `project_id: integer` | `tasks: Task[]` | `404 PROJECT_NOT_FOUND`, `500 STORAGE_ERROR` | R-01/R-02, F-05, T-MVP-02 |
| 브라우저 → `POST /api/v1/projects/{project_id}/tasks` | `title: string`, `description: string|null`, `assignee: string|null`, `start_date/due_date: YYYY-MM-DD`, `priority: enum`, `status: enum` | `task: Task`, `warnings: ConflictWarning[]` (없으면 빈 배열) | `404 PROJECT_NOT_FOUND`, `422 VALIDATION_ERROR`, `500 STORAGE_ERROR` | R-02/R-03/R-05, F-04/F-09/F-10, T-MVP-02/T-MVP-04 |
| 브라우저 → `PATCH /api/v1/tasks/{task_id}` | 변경할 task 필드 일부 | `task: Task`, `warnings: ConflictWarning[]` | `404 TASK_NOT_FOUND`, `422 VALIDATION_ERROR`, `500 STORAGE_ERROR` | R-02/R-03/R-05, F-06/F-10 |
| 브라우저 → `GET /api/v1/projects/{project_id}/schedule` | `project_id`, 기준 날짜(기본 오늘, 테스트 시 고정 가능) | `items: ScheduleItem[]` (`task`, `risk_type`, `color_label`) | `404 PROJECT_NOT_FOUND`, `500 STORAGE_ERROR` | R-04, F-07/F-08, T-MVP-03 |
| 브라우저 → `GET /api/v1/dashboard` | 기준 날짜(기본 오늘) | `totals`, `projects: ProjectSummary[]`, `late_tasks`, `due_soon_tasks` | `500 STORAGE_ERROR` | R-06/R-08, F-11~F-13, T-MVP-05 |
| 브라우저 → `GET /api/v1/projects/{project_id}/summary` | `project_id`, 기준 날짜 | `summary: ProjectSummary`, `late_tasks`, `due_soon_tasks` | `404 PROJECT_NOT_FOUND`, `500 STORAGE_ERROR` | R-06/R-08, F-12/F-14, T-MVP-05 |

### 응답 데이터 타입 초안

- `Task`: `id: integer`, `project_id: integer`, `title: string`, `description: string|null`, `assignee: string|null`, `start_date: date`, `due_date: date`, `priority: MoSCoW`, `status: TaskStatus`, `completed_at: date|null`.
- `TaskStatus`: MVP 기본값으로 `todo | in_progress | done`을 구현했다. `blocked` 등 추가 상태는 미정이다.
- `ConflictWarning`: `task_id: integer`, `title: string`, `assignee: string`, `overlap_start: date`, `overlap_end: date`.
- `ScheduleItem`: `task: Task`, `risk_type: late | due_soon | in_progress | normal`, `color_label: red | orange | blue | neutral`.
- `ProjectSummary`: `project_id`, `project_name`, `total_tasks`, `in_progress_tasks`, `completed_tasks`, `progress_percent`, `completion_percent`, `late_count`, `due_soon_count`.

### API → 서비스 → SQLite 흐름

```text
브라우저 입력 폼
  → FastAPI route: HTTP/경로 및 JSON 입력 검증
  → schema: 타입·필수 필드·enum 확인
  → service: 업무 규칙(날짜·충돌·상태·집계) 적용
  → repository: 파라미터 바인딩 SQL 실행
  → SQLite: projects/tasks 저장 또는 조회
  → repository가 도메인 데이터 반환
  → service가 색상/경고/집계 결과 구성
  → route가 JSON 응답
  → 브라우저가 일정·목록·대시보드 결과 표시
```

**신규 task 저장 예시:** 브라우저가 프로젝트 ID와 task 필드를 전송한다 → route/schema가 형식과 필수값을 확인한다 → `task_service`가 프로젝트 존재와 시작일 ≤ 마감일을 확인한다 → `schedule_service`가 동일 담당자 일정 충돌을 탐지한다 → 충돌이 있으면 경고 후보를 만들고(현재 MVP 제안은 저장 허용) task를 repository에 저장한다 → 생성된 task와 경고 배열을 반환한다 → 화면이 저장된 task와 알림을 보여준다.

**대시보드 조회 예시:** 브라우저가 dashboard API를 요청한다 → dashboard service가 project/task repository 조회를 조합한다 → 일정 service가 각 task의 지연·3일 이내 임박·진행 상태를 계산한다 → 합의된 수식으로 전체/프로젝트별 집계를 만든다 → 응답 DTO를 반환한다 → 대시보드가 숫자, 위험 task, 상태 색상 범례를 표시한다.

## 5. 상태와 오류 흐름

| 상황 | 처리 위치 | 응답/화면 동작 | 진행 상태 |
| --- | --- | --- | --- |
| 입력이 유효하고 저장 성공 | schema → service → repository | 생성/수정된 데이터 반환 후 화면 목록 갱신 | 성공 |
| 제목 누락, enum 오류, 날짜 형식/순서 오류 | schema/service | `422 VALIDATION_ERROR`, 필드와 수정 안내 표시; 저장하지 않음 | 실패, 입력 수정 후 재요청 |
| 프로젝트/task 식별자를 찾지 못함 | service/repository | `404 PROJECT_NOT_FOUND` 또는 `404 TASK_NOT_FOUND` | 실패, 목록으로 돌아갈 수 있음 |
| 같은 담당자 기간이 겹침 | schedule service | 저장 결과와 함께 `warnings`에 충돌 상대/기간 표시 | 경고 후 저장 허용을 임시 기본값으로 구현 |
| DB 연결·읽기·쓰기 실패 | db/repository | `500 STORAGE_ERROR`, 일반적인 재시도 안내; SQL·경로·예외 스택은 사용자에게 노출하지 않음 | 요청 실패; 성공으로 표시하지 않음 |
| 앱 시작 시 DB 초기화 실패 | `main.py` 시작 단계 | 앱을 정상 서비스 상태로 표시하지 않고 로그에 원인 기록 | 시작 실패, 저장/조회 기능 모두 중지 |
| 대시보드 데이터 0건 | dashboard service/UI | 0건 또는 빈 상태 안내, 오류로 취급하지 않음 | 정상 빈 상태 |

HTTP API의 공통 오류 모양은 `{ "error": { "code": "...", "message": "...", "field_errors": {} } }`로 제안한다. 외부 API·메일·모델 호출이 없어 재시도 큐, 중복 방지 키, Agent 상태 관리는 MVP 구조에 적용하지 않는다.

## 6. 실행과 검증

| 항목 | 설계 |
| --- | --- |
| 백엔드 의존성 | FastAPI, Uvicorn, Pydantic, python-dotenv. SQLite는 Python 표준 라이브러리 `sqlite3`. 호환 버전 범위는 `webapp/requirements.txt`에 기록. |
| 환경 설정 이름 | `APP_ENV`, `DATABASE_PATH` 제안. 비밀값 없음. `.env.example`에 실제 자격 증명을 넣지 않음. |
| 실행 명령 | `cd webapp`; 가상환경 준비 후 `python -m uvicorn app.main:app --reload`. 상세 절차는 `webapp/README.md`. |
| 정상 검증 | T-MVP-01~05: DB 보존, 프로젝트/task 입력·조회, 일정 상태 표시, 충돌 경고, 대시보드 수치를 고정 입력과 대조. |
| 오류 검증 | T-MVP-06: 필수값·날짜 오류·DB 실패 안내와 내부 경로 미노출 확인. |
| 실제 실행 결과 | 구현 및 실행 안내는 작성했으나 의존성 설치와 API 시나리오 실행은 하지 않음. |

## 확인 필요 사항과 단계 판정

| 미정 사항 | 담당·확인 방법·시점 | 영향·진행 가능 범위 |
| --- | --- | --- |
| Jinja2 기반 화면을 유지할지, 향후 별도 React UI로 전환할지 | 사용자/강사 확인, UI 확장 시 | 현재는 MVP 범위에 맞춰 FastAPI와 같은 프로세스에서 화면을 제공한다. |
| 상태값, 완료일 자동 입력/재개, 진행률·완료율 공식 | 사용자 확인, API 계약 확정 전 | task schema, DB 제약, dashboard 응답과 기대 수치에 영향. 제안 enum/필드만 기록했다. |
| 담당자 필수 여부, 일정 날짜 필수 여부, 충돌 경계/완료 작업 제외/저장 허용 여부 | 사용자 확인, task API·DB 제약 확정 전 | 입력 validation, overlap query, 충돌 응답 및 데이터 제약에 영향. |
| 지연/임박/진행 조건이 겹칠 때 색상 우선순위와 기준 날짜/시간대 | 사용자 확인, schedule API 확정 전 | `risk_type`과 화면 색상, 날짜 경계 테스트에 영향. |
| SQLite DB 파일의 위치, 삭제·백업·스키마 변경 방식 | 사용자/강사 확인, 구현·운영 전 | 데이터 보존·이관·삭제 절차에 영향. DB 파일은 기본적으로 소스 관리 제외로 설계했다. |
| 실행/배포 환경과 패키지 버전 | 사용자/강사 확인, 구조 생성 전 | README 명령, 호스트/포트, 의존성 고정 방식에 영향. 모델/MCP는 사용 요구가 없어 선택하지 않았다. |

- 판정: **보완 필요**
- 근거: 문서의 백엔드 경로와 API 계약을 `webapp/`에 구현하고 API 명세·실행 안내를 추가했다. 의존성 설치 및 API의 실제 동작 확인은 남아 있으며 일부 업무 정책은 MVP 계획의 임시값이다.
- 실행 검증: 미실행(수동 시나리오 목록은 `docs/backend-checklist.md`).
- 다음 권장 작업: 정책을 확정한 뒤 웹 앱을 실행하고 T-MVP-01~06 확인 결과를 기록한다.
