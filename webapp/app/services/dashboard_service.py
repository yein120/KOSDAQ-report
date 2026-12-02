from datetime import date
from app.repositories import project_repository, task_repository
from app.services import schedule_service


def _summary(project: dict, tasks: list[dict], as_of: date) -> dict:
    total = len(tasks)
    in_progress = sum(task["status"] == "in_progress" for task in tasks)
    completed = sum(task["status"] == "done" for task in tasks)
    classified = [(task, schedule_service.classify(task, as_of)[0]) for task in tasks]
    return {
        "project_id": project["id"], "project_name": project["name"], "total_tasks": total,
        "in_progress_tasks": in_progress, "completed_tasks": completed,
        "progress_percent": round((in_progress + completed) * 100 / total, 1) if total else 0.0,
        "completion_percent": round(completed * 100 / total, 1) if total else 0.0,
        "late_count": sum(risk == "late" for _, risk in classified),
        "due_soon_count": sum(risk == "due_soon" for _, risk in classified),
    }


def dashboard(connection, as_of: date) -> dict:
    projects = project_repository.list_all(connection)
    tasks = task_repository.list_all(connection)
    by_project = {project["id"]: [] for project in projects}
    for task in tasks:
        by_project.setdefault(task["project_id"], []).append(task)
    summaries = [_summary(project, by_project[project["id"]], as_of) for project in projects]
    summary = _summary({"id": 0, "name": "전체"}, tasks, as_of)
    late_tasks = [task for task in tasks if schedule_service.classify(task, as_of)[0] == "late"]
    due_soon_tasks = [task for task in tasks if schedule_service.classify(task, as_of)[0] == "due_soon"]
    return {
        "as_of": as_of,
        "totals": {"project_count": len(projects), "total_tasks": summary["total_tasks"],
                   "in_progress_tasks": summary["in_progress_tasks"], "completed_tasks": summary["completed_tasks"],
                   "progress_percent": summary["progress_percent"], "completion_percent": summary["completion_percent"],
                   "late_count": summary["late_count"], "due_soon_count": summary["due_soon_count"]},
        "projects": summaries, "late_tasks": late_tasks, "due_soon_tasks": due_soon_tasks,
    }


def project_summary(connection, project_id: int, as_of: date) -> dict:
    project = project_repository.get(connection, project_id)
    if project is None:
        from app.api.errors import not_found
        raise not_found("PROJECT_NOT_FOUND", "프로젝트를 찾을 수 없습니다.")
    tasks = task_repository.list_by_project(connection, project_id)
    summary = _summary(project, tasks, as_of)
    return {"as_of": as_of, "summary": summary,
            "late_tasks": [task for task in tasks if schedule_service.classify(task, as_of)[0] == "late"],
            "due_soon_tasks": [task for task in tasks if schedule_service.classify(task, as_of)[0] == "due_soon"]}
