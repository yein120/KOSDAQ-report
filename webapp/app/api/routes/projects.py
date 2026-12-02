import logging
import sqlite3
from fastapi import APIRouter, Depends, status
from app.api.errors import storage_error
from app.api.schemas.projects import ProjectCreate, ProjectList, ProjectRead
from app.db.connection import db_session
from app.services import project_service

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/projects", tags=["projects"])


@router.post("", response_model=ProjectRead, status_code=status.HTTP_201_CREATED)
def create_project(payload: ProjectCreate):
    try:
        with db_session() as connection:
            return project_service.create(connection, payload)
    except sqlite3.Error:
        logger.exception("Could not create project in SQLite")
        raise storage_error()


@router.get("", response_model=ProjectList)
def list_projects():
    try:
        with db_session() as connection:
            return {"projects": project_service.list_projects(connection)}
    except sqlite3.Error:
        logger.exception("Could not list projects from SQLite")
        raise storage_error()
