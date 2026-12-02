from datetime import date
from app.api.errors import AppError, not_found
from app.repositories import task_repository
from app.services import project_service, schedule_service


def create(connection, project_id: int, payload):
    project_service.require_project(connection, project_id)
    fields = payload.model_dump()
    warnings = schedule_service.warnings_for(connection, fields["assignee"], fields["start_date"], fields["due_date"])
    task = task_repository.create(connection, project_id, fields)
    return task, warnings


def list_for_project(connection, project_id: int):
    project_service.require_project(connection, project_id)
    return task_repository.list_by_project(connection, project_id)


def update(connection, task_id: int, payload):
    current = task_repository.get(connection, task_id)
    if current is None:
        raise not_found("TASK_NOT_FOUND", "작업을 찾을 수 없습니다.")
    fields = payload.model_dump(exclude_unset=True)
    if not fields:
        raise AppError(422, "VALIDATION_ERROR", "변경할 필드를 하나 이상 보내야 합니다.")
    merged = {**current, **fields}
    start_date = merged["start_date"] if isinstance(merged["start_date"], date) else date.fromisoformat(merged["start_date"])
    due_date = merged["due_date"] if isinstance(merged["due_date"], date) else date.fromisoformat(merged["due_date"])
    if start_date > due_date:
        raise AppError(422, "VALIDATION_ERROR", "시작일은 마감일보다 늦을 수 없습니다.",
                       {"start_date": "마감일 이전 날짜를 입력해 주세요."})
    assignee = merged.get("assignee")
    warnings = schedule_service.warnings_for(connection, assignee, start_date, due_date, task_id)
    return task_repository.update(connection, task_id, fields), warnings


def schedule(connection, project_id: int, as_of: date):
    tasks = list_for_project(connection, project_id)
    return schedule_service.schedule_items(tasks, as_of)
