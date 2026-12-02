import logging
import sqlite3
from datetime import date
from fastapi import APIRouter, status
from app.api.errors import storage_error
from app.api.schemas.dashboard import ScheduleList
from app.api.schemas.tasks import TaskCreate, TaskCreateResult, TaskList, TaskUpdate, TaskUpdateResult
from app.db.connection import db_session
from app.services import task_service

logger = logging.getLogger(__name__)
router = APIRouter(tags=["tasks"])


@router.get("/projects/{project_id}/tasks", response_model=TaskList)
def list_tasks(project_id: int):
    try:
        with db_session() as connection:
            return {"tasks": task_service.list_for_project(connection, project_id)}
    except sqlite3.Error:
        logger.exception("Could not list tasks from SQLite")
        raise storage_error()


@router.post("/projects/{project_id}/tasks", response_model=TaskCreateResult, status_code=status.HTTP_201_CREATED)
def create_task(project_id: int, payload: TaskCreate):
    try:
        with db_session() as connection:
            task, warnings = task_service.create(connection, project_id, payload)
            return {"task": task, "warnings": warnings}
    except sqlite3.Error:
        logger.exception("Could not create task in SQLite")
        raise storage_error()


@router.patch("/tasks/{task_id}", response_model=TaskUpdateResult)
def update_task(task_id: int, payload: TaskUpdate):
    try:
        with db_session() as connection:
            task, warnings = task_service.update(connection, task_id, payload)
            return {"task": task, "warnings": warnings}
    except sqlite3.Error:
        logger.exception("Could not update task in SQLite")
        raise storage_error()


@router.get("/projects/{project_id}/schedule", response_model=ScheduleList)
def project_schedule(project_id: int, as_of: date | None = None):
    as_of = as_of or date.today()
    try:
        with db_session() as connection:
            items = task_service.schedule(connection, project_id, as_of)
            return {"project_id": project_id, "as_of": as_of, "items": items}
    except sqlite3.Error:
        logger.exception("Could not load schedule from SQLite")
        raise storage_error()
