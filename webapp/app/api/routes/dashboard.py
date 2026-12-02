import logging
import sqlite3
from datetime import date
from fastapi import APIRouter
from app.api.errors import storage_error
from app.api.schemas.dashboard import DashboardResponse, ProjectSummaryResponse
from app.db.connection import db_session
from app.services import dashboard_service

logger = logging.getLogger(__name__)
router = APIRouter(tags=["dashboard"])


@router.get("/dashboard", response_model=DashboardResponse)
def dashboard(as_of: date | None = None):
    as_of = as_of or date.today()
    try:
        with db_session() as connection:
            return dashboard_service.dashboard(connection, as_of)
    except sqlite3.Error:
        logger.exception("Could not load dashboard from SQLite")
        raise storage_error()


@router.get("/projects/{project_id}/summary", response_model=ProjectSummaryResponse)
def project_summary(project_id: int, as_of: date | None = None):
    as_of = as_of or date.today()
    try:
        with db_session() as connection:
            return dashboard_service.project_summary(connection, project_id, as_of)
    except sqlite3.Error:
        logger.exception("Could not load project summary from SQLite")
        raise storage_error()
