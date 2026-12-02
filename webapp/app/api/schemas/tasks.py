from datetime import date, datetime
from enum import Enum
from pydantic import BaseModel, ConfigDict, StringConstraints, model_validator
from typing import Annotated


class Priority(str, Enum):
    MUST = "Must"
    SHOULD = "Should"
    COULD = "Could"
    WONT = "Won't"


class TaskStatus(str, Enum):
    TODO = "todo"
    IN_PROGRESS = "in_progress"
    DONE = "done"


TaskTitle = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
TaskText = Annotated[str | None, StringConstraints(strip_whitespace=True, max_length=4000)]
AssigneeText = Annotated[str | None, StringConstraints(strip_whitespace=True, max_length=120)]


class TaskCreate(BaseModel):
    title: TaskTitle
    description: TaskText = None
    assignee: AssigneeText = None
    start_date: date
    due_date: date
    priority: Priority
    status: TaskStatus = TaskStatus.TODO

    @model_validator(mode="after")
    def check_date_order(self):
        if self.start_date > self.due_date:
            raise ValueError("start_date는 due_date보다 늦을 수 없습니다.")
        return self


class TaskUpdate(BaseModel):
    title: TaskTitle | None = None
    description: TaskText = None
    assignee: AssigneeText = None
    start_date: date | None = None
    due_date: date | None = None
    priority: Priority | None = None
    status: TaskStatus | None = None

    @model_validator(mode="after")
    def reject_empty_patch(self):
        if not self.model_fields_set:
            raise ValueError("변경할 필드를 하나 이상 보내야 합니다.")
        for field in ("title", "start_date", "due_date", "priority", "status"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field}에는 null을 사용할 수 없습니다.")
        return self


class TaskRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    project_id: int
    title: str
    description: str | None
    assignee: str | None
    start_date: date
    due_date: date
    priority: Priority
    status: TaskStatus
    completed_at: date | None
    created_at: datetime
    updated_at: datetime


class ConflictWarning(BaseModel):
    task_id: int
    title: str
    assignee: str
    overlap_start: date
    overlap_end: date


class TaskCreateResult(BaseModel):
    task: TaskRead
    warnings: list[ConflictWarning]


class TaskUpdateResult(TaskCreateResult):
    pass


class TaskList(BaseModel):
    tasks: list[TaskRead]
