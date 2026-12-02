import sqlite3
from datetime import datetime, timezone


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def create(connection: sqlite3.Connection, project_id: int, fields: dict) -> dict:
    now = _now()
    data = {**fields, "project_id": project_id}
    data["start_date"] = data["start_date"].isoformat()
    data["due_date"] = data["due_date"].isoformat()
    data["priority"] = data["priority"].value
    data["status"] = data["status"].value
    completed_at = datetime.now(timezone.utc).date().isoformat() if data["status"] == "done" else None
    cursor = connection.execute(
        """INSERT INTO tasks(project_id,title,description,assignee,start_date,due_date,priority,status,
           completed_at,created_at,updated_at) VALUES (:project_id,:title,:description,:assignee,:start_date,
           :due_date,:priority,:status,:completed_at,:created_at,:updated_at)""",
        {**data, "completed_at": completed_at, "created_at": now, "updated_at": now},
    )
    return get(connection, cursor.lastrowid)


def get(connection: sqlite3.Connection, task_id: int) -> dict | None:
    row = connection.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
    return dict(row) if row else None


def list_by_project(connection: sqlite3.Connection, project_id: int) -> list[dict]:
    return [dict(row) for row in connection.execute(
        "SELECT * FROM tasks WHERE project_id = ? ORDER BY start_date, due_date, id", (project_id,)
    )]


def list_all(connection: sqlite3.Connection) -> list[dict]:
    return [dict(row) for row in connection.execute("SELECT * FROM tasks ORDER BY due_date, id")]


def conflicts(connection: sqlite3.Connection, assignee: str, start_date: str, due_date: str,
              exclude_task_id: int | None = None) -> list[dict]:
    sql = """SELECT id, title, assignee, start_date, due_date FROM tasks
             WHERE lower(trim(assignee)) = lower(trim(?)) AND status != 'done'
             AND start_date <= ? AND due_date >= ?"""
    params: list[object] = [assignee, due_date, start_date]
    if exclude_task_id is not None:
        sql += " AND id != ?"
        params.append(exclude_task_id)
    sql += " ORDER BY start_date, id"
    return [dict(row) for row in connection.execute(sql, params)]


def update(connection: sqlite3.Connection, task_id: int, fields: dict) -> dict | None:
    current = get(connection, task_id)
    if current is None:
        return None
    updates = {}
    for key, value in fields.items():
        if hasattr(value, "isoformat"):
            value = value.isoformat()
        elif hasattr(value, "value"):
            value = value.value
        updates[key] = value
    status = updates.get("status", current["status"])
    if status == "done":
        updates["completed_at"] = current["completed_at"] or datetime.now(timezone.utc).date().isoformat()
    else:
        updates["completed_at"] = None
    updates["updated_at"] = _now()
    columns = ", ".join(f"{column} = :{column}" for column in updates)
    connection.execute(f"UPDATE tasks SET {columns} WHERE id = :task_id", {**updates, "task_id": task_id})
    return get(connection, task_id)
