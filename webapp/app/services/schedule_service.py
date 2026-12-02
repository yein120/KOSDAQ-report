from datetime import date, timedelta
from app.repositories import task_repository


def _date(value) -> date:
    return value if isinstance(value, date) else date.fromisoformat(value)


def warnings_for(connection, assignee: str | None, start_date: date, due_date: date,
                 exclude_task_id: int | None = None) -> list[dict]:
    if not assignee or not assignee.strip():
        return []
    rows = task_repository.conflicts(connection, assignee.strip(), start_date.isoformat(),
                                     due_date.isoformat(), exclude_task_id)
    return [{
        "task_id": row["id"], "title": row["title"], "assignee": row["assignee"],
        "overlap_start": max(start_date, _date(row["start_date"])),
        "overlap_end": min(due_date, _date(row["due_date"])),
    } for row in rows]


def classify(task: dict, as_of: date) -> tuple[str, str]:
    due = _date(task["due_date"])
    if task["status"] != "done" and due < as_of:
        return "late", "red"
    if task["status"] != "done" and as_of <= due <= as_of + timedelta(days=3):
        return "due_soon", "orange"
    if task["status"] == "in_progress":
        return "in_progress", "blue"
    return "normal", "neutral"


def schedule_items(tasks: list[dict], as_of: date) -> list[dict]:
    return [{"task": task, "risk_type": classify(task, as_of)[0],
             "color_label": classify(task, as_of)[1]} for task in tasks]
