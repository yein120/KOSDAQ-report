from app.api.schemas.recommendations import (
    RecommendationValidationRequest,
    RecommendationValidationResponse,
)


def validate_request(
    _payload: RecommendationValidationRequest,
) -> RecommendationValidationResponse:
    """Return success after the request schema has validated its structure."""

    return RecommendationValidationResponse(valid=True)
