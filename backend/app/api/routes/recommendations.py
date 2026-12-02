import sqlite3

from fastapi import APIRouter, HTTPException, status

from app.api.schemas.recommendations import (
    RecommendationErrorBody,
    RecommendationRequest,
    RecommendationResult,
    RecommendationValidationRequest,
    RecommendationValidationResponse,
)
from app.core.catalog import get_catalog
from app.providers.krx_client import KRXProviderError
from app.repositories.recommendation_repository import RecommendationRepository
from app.services.recommendation_service import RecommendationService
from app.services.recommendation_validation_service import validate_request


router = APIRouter(tags=["recommendations"])
repository = RecommendationRepository()
recommendation_service = RecommendationService(repository=repository)


@router.get("/options", summary="V1 입력 선택지")
def options() -> dict[str, object]:
    return get_catalog()


@router.get("/universe", summary="KRX 전체 ETF의 분류별 개수")
def universe() -> dict[str, object]:
    try:
        return recommendation_service.universe()
    except KRXProviderError as exc:
        raise HTTPException(
            status_code=503 if exc.code == "KRX_CREDENTIALS_MISSING" else 502,
            detail={"code": exc.code, "message": exc.message, "retryable": exc.retryable},
        ) from None


@router.post(
    "/recommendations/validate",
    response_model=RecommendationValidationResponse,
    summary="V1 추천 입력 구조 검증",
)
def validate_recommendation_input(
    payload: RecommendationValidationRequest,
) -> RecommendationValidationResponse:
    return validate_request(payload)


@router.post(
    "/recommendations",
    response_model=RecommendationResult,
    responses={
        502: {"model": RecommendationErrorBody},
        503: {"model": RecommendationErrorBody},
    },
    summary="KRX 자료 기반 V1 ETF 추천",
)
def create_recommendation(payload: RecommendationRequest) -> RecommendationResult:
    try:
        return RecommendationResult.model_validate(recommendation_service.recommend(payload))
    except KRXProviderError as exc:
        response_status = status.HTTP_503_SERVICE_UNAVAILABLE if exc.code == "KRX_CREDENTIALS_MISSING" else status.HTTP_502_BAD_GATEWAY
        raise HTTPException(
            status_code=response_status,
            detail={"code": exc.code, "message": exc.message, "retryable": exc.retryable},
        ) from exc
    except (sqlite3.Error, OSError) as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"code": "STORAGE_ERROR", "message": "추천 결과를 저장하지 못했습니다.", "retryable": True},
        ) from exc


@router.get(
    "/recommendations/{result_id}",
    response_model=RecommendationResult,
    summary="V1 추천 결과 조회",
)
def get_recommendation(result_id: str) -> RecommendationResult:
    try:
        result = repository.get(result_id)
    except (sqlite3.Error, OSError) as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail={"code": "STORAGE_ERROR", "message": "추천 결과를 조회하지 못했습니다.", "retryable": True},
        ) from exc
    if result is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "RESULT_NOT_FOUND", "message": "해당 추천 결과를 찾을 수 없습니다.", "retryable": False},
        )
    return RecommendationResult.model_validate(result)
