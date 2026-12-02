from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.core.config import database_path


class RecommendationRepository:
    def __init__(self, path: Path | None = None):
        self.path = path or database_path()

    def _connect(self) -> sqlite3.Connection:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        connection = sqlite3.connect(self.path, timeout=10)
        connection.row_factory = sqlite3.Row
        return connection

    def save(self, result: dict[str, Any]) -> None:
        with self._connect() as connection:
            connection.execute(
                """CREATE TABLE IF NOT EXISTS recommendation_results (
                    result_id TEXT PRIMARY KEY,
                    status TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    response_json TEXT NOT NULL
                )"""
            )
            connection.execute(
                """INSERT INTO recommendation_results(result_id, status, created_at, response_json)
                   VALUES (?, ?, ?, ?)
                   ON CONFLICT(result_id) DO UPDATE SET
                     status=excluded.status,
                     response_json=excluded.response_json""",
                (
                    result["result_id"],
                    result["status"],
                    datetime.now(timezone.utc).isoformat(),
                    json.dumps(result, ensure_ascii=False, separators=(",", ":")),
                ),
            )

    def get(self, result_id: str) -> dict[str, Any] | None:
        with self._connect() as connection:
            connection.execute(
                """CREATE TABLE IF NOT EXISTS recommendation_results (
                    result_id TEXT PRIMARY KEY,
                    status TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    response_json TEXT NOT NULL
                )"""
            )
            row = connection.execute(
                "SELECT response_json FROM recommendation_results WHERE result_id = ?",
                (result_id,),
            ).fetchone()
        if row is None:
            return None
        return json.loads(row["response_json"])

    def get_readonly(self, result_id: str) -> dict[str, Any] | None:
        """Read an existing result without creating a database or schema."""
        if not self.path.exists():
            return None
        database_uri = f"{self.path.resolve().as_uri()}?mode=ro"
        with sqlite3.connect(database_uri, uri=True, timeout=10) as connection:
            connection.row_factory = sqlite3.Row
            row = connection.execute(
                "SELECT response_json FROM recommendation_results WHERE result_id = ?",
                (result_id,),
            ).fetchone()
        if row is None:
            return None
        return json.loads(row["response_json"])
