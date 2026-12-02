from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class RecommendationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    options_version: Literal["v2.0.0"]
    theme_ids: Annotated[list[str], Field(max_length=40)] = Field(default_factory=list)
    risk_profile_id: Literal["conservative", "balanced", "growth", "aggressive"]

    @field_validator("theme_ids")
    @classmethod
    def validate_categories(cls, values: list[str]) -> list[str]:
        from app.core.taxonomy import CATEGORY_IDS
        if any(value not in CATEGORY_IDS for value in values):
            raise ValueError("지원하지 않는 분류입니다.")
        return list(dict.fromkeys(values))


RecommendationValidationRequest = RecommendationRequest


class RecommendationValidationResponse(BaseModel):
    valid: Literal[True] = True


class MetricValue(BaseModel):
    id: str
    label: str
    value: float
    unit: str
    observation_start: str | None
    observation_end: str


class ThemeEvidence(BaseModel):
    field: str
    matched_keyword: str
    matched_text: str


class FilterResult(BaseModel):
    id: str
    label: str
    passed: bool
    reason: str


class CumulativeReturn(BaseModel):
    months: Literal[1, 3, 6, 9, 12]
    value: float | None
    start_date: str | None
    end_date: str
    status: Literal["available", "insufficient_history"]


class CandidateResult(BaseModel):
    rank: int
    etf_code: str
    official_name: str
    index_name: str | None
    score: float
    metrics: list[MetricValue]
    theme_evidence: list[ThemeEvidence]
    filter_results: list[FilterResult]
    categories: list[str] = Field(default_factory=list)
    latest_price: float | None = None
    cumulative_returns: list[CumulativeReturn] = Field(default_factory=list)


class RecommendationResult(BaseModel):
    result_id: str
    status: str
    candidate_count: int
    as_of_date: str | None
    collected_at: str
    source: Literal["KRX"]
    data_mode: Literal["LIVE_API"]
    options_version: str
    rule_version: str
    theme_mapping_version: str
    classification_map_version: str
    observation_period: str
    request_summary: dict[str, object]
    message: str
    excluded_count: int = 0
    excluded_reasons: list[str] = Field(default_factory=list)
    data_quality: dict[str, object] = Field(default_factory=dict)
    candidates: list[CandidateResult] = Field(default_factory=list)


class RecommendationErrorBody(BaseModel):
    code: str
    message: str
    retryable: bool = False
