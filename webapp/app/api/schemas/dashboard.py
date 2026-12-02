from datetime import date
from pydantic import BaseModel
from app.api.schemas.tasks import TaskRead


class ScheduleItem(BaseModel):
    task: TaskRead
    risk_type: str
    color_label: str


class ScheduleList(BaseModel):
    project_id: int
    as_of: date
    items: list[ScheduleItem]


class ProjectSummary(BaseModel):
    project_id: int
    project_name: str
    total_tasks: int
    in_progress_tasks: int
    completed_tasks: int
    progress_percent: float
    completion_percent: float
    late_count: int
    due_soon_count: int


class DashboardTotals(BaseModel):
    project_count: int
    total_tasks: int
    in_progress_tasks: int
    completed_tasks: int
    progress_percent: float
    completion_percent: float
    late_count: int
    due_soon_count: int


class DashboardResponse(BaseModel):
    as_of: date
    totals: DashboardTotals
    projects: list[ProjectSummary]
    late_tasks: list[TaskRead]
    due_soon_tasks: list[TaskRead]


class ProjectSummaryResponse(BaseModel):
    as_of: date
    summary: ProjectSummary
    late_tasks: list[TaskRead]
    due_soon_tasks: list[TaskRead]
