from app.api.errors import not_found
from app.repositories import project_repository


def create(connection, payload):
    return project_repository.create(connection, payload.name, payload.description)


def list_projects(connection):
    return project_repository.list_all(connection)


def require_project(connection, project_id: int):
    project = project_repository.get(connection, project_id)
    if project is None:
        raise not_found("PROJECT_NOT_FOUND", "프로젝트를 찾을 수 없습니다.")
    return project
