from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, StringConstraints
from typing import Annotated


NonEmptyId = Annotated[str, StringConstraints(strict=True, strip_whitespace=True, min_length=1, max_length=80)]


class ETFCredentialStatus(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str
    configured: bool


class ETFStageStatus(BaseModel):
    model_config = ConfigDict(extra="forbid")

    stage: Literal["v1", "v2_a", "v2_b"]
    status: Literal["not_implemented", "blocked"]
    title: str
    reasons: list[str]
    credentials: list[ETFCredentialStatus]


class ETFServiceStatus(BaseModel):
    model_config = ConfigDict(extra="forbid")

    service: Literal["domestic_equity_etf"] = "domestic_equity_etf"
    recommendation_available: bool = False
    checked_at: datetime
    stages: list[ETFStageStatus]


class ETFRecommendationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    theme_id: NonEmptyId
    risk_profile_id: NonEmptyId


class ETFAnalysisRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    v1_result_id: NonEmptyId
