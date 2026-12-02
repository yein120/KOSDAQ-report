import sqlite3
from datetime import datetime, timezone


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def create(connection: sqlite3.Connection, name: str, description: str | None) -> dict:
    now = _now()
    cursor = connection.execute(
        "INSERT INTO projects(name, description, created_at, updated_at) VALUES (?, ?, ?, ?)",
        (name, description, now, now),
    )
    return dict(connection.execute("SELECT * FROM projects WHERE id = ?", (cursor.lastrowid,)).fetchone())


def list_all(connection: sqlite3.Connection) -> list[dict]:
    return [dict(row) for row in connection.execute("SELECT * FROM projects ORDER BY id DESC")]


def get(connection: sqlite3.Connection, project_id: int) -> dict | None:
    row = connection.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
    return dict(row) if row else None
