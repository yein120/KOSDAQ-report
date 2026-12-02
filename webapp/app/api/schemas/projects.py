from datetime import datetime
from pydantic import BaseModel, ConfigDict, StringConstraints
from typing import Annotated


NonEmptyText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
OptionalText = Annotated[str | None, StringConstraints(strip_whitespace=True, max_length=2000)]


class ProjectCreate(BaseModel):
    name: NonEmptyText
    description: OptionalText = None


class ProjectRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    description: str | None
    created_at: datetime
    updated_at: datetime


class ProjectList(BaseModel):
    projects: list[ProjectRead]
