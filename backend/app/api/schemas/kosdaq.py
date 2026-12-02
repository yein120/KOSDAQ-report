from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


class KOSDAQRecommendationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    catalog_version: Literal["kosdaq-v1.0"]
    profile_id: Literal["stable", "balanced", "growth", "return"]
    industry_ids: Annotated[list[str], Field(max_length=20)] = Field(default_factory=list)
    # Repeated codes are meaningful user selections and must not be deduplicated here.
    stock_codes: Annotated[list[str], Field(max_length=100)] = Field(default_factory=list)

    @field_validator("industry_ids")
    @classmethod
    def validate_industries(cls, values: list[str]) -> list[str]:
        from app.services.kosdaq_service import INDUSTRY_LABELS
        if any(value not in INDUSTRY_LABELS for value in values):
            raise ValueError("지원하지 않는 산업 분류입니다.")
        return list(dict.fromkeys(values))

    @field_validator("stock_codes")
    @classmethod
    def validate_codes(cls, values: list[str]) -> list[str]:
        if any(not value.strip() or len(value.strip()) > 20 for value in values):
            raise ValueError("종목코드 형식을 확인해 주세요.")
        return [value.strip() for value in values]
