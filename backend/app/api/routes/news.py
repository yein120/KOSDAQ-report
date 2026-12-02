from __future__ import annotations

import sqlite3

from fastapi import APIRouter, HTTPException

from app.api.schemas.news import CandidateNewsResponse
from app.providers.naver_news_client import NaverNewsClient, NaverNewsError
from app.repositories.recommendation_repository import RecommendationRepository


router = APIRouter(tags=["V2-A news"])
repository = RecommendationRepository()
news_client = NaverNewsClient()


@router.get(
    "/recommendations/{result_id}/candidates/{etf_code}/news",
    response_model=CandidateNewsResponse,
    summary="저장된 V1 ETF 후보의 네이버 뉴스 검색결과",
)
def candidate_news(result_id: str, etf_code: str) -> CandidateNewsResponse:
    try:
        result = repository.get_readonly(result_id)
    except (sqlite3.Error, OSError):
        raise HTTPException(
            status_code=500,
            detail={"code": "STORAGE_ERROR", "message": "V1 결과를 조회하지 못했습니다."},
        ) from None

    if result is None:
        raise HTTPException(
            status_code=404,
            detail={"code": "RESULT_NOT_FOUND", "message": "V1 추천 결과를 찾을 수 없습니다."},
        )

    candidate = next(
        (item for item in result.get("candidates", []) if item.get("etf_code") == etf_code),
        None,
    )
    if candidate is None:
        raise HTTPException(
            status_code=404,
            detail={"code": "CANDIDATE_NOT_FOUND", "message": "이 V1 결과에 해당 ETF 후보가 없습니다."},
        )

    try:
        search_result = news_client.search(candidate["official_name"])
    except NaverNewsError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={"code": exc.code, "message": exc.message},
        ) from None

    items = search_result["items"]
    return CandidateNewsResponse(
        result_id=result_id,
        etf_code=etf_code,
        official_name=candidate["official_name"],
        status="completed" if items else "no_results",
        last_build_date=search_result["last_build_date"],
        received_at=search_result["received_at"],
        total=search_result["total"],
        items=items,
    )
