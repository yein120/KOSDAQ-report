from fastapi import APIRouter, status
from fastapi.responses import HTMLResponse
from fastapi.templating import Jinja2Templates
from fastapi import Request

from app.api.schemas.etf import ETFAnalysisRequest, ETFRecommendationRequest, ETFServiceStatus
from app.core.config import APP_DIR
from app.services import etf_service


router = APIRouter(tags=["ETF service"])
templates = Jinja2Templates(directory=APP_DIR / "templates")


@router.get("/etf", response_class=HTMLResponse, include_in_schema=False)
def etf_page(request: Request):
    return templates.TemplateResponse(
        request=request,
        name="etf.html",
        context={"page_title": "ETF 후보 분석"},
    )


@router.get("/api/etf/status", response_model=ETFServiceStatus)
def get_etf_status():
    return etf_service.service_status()


@router.post("/api/etf/recommendations", status_code=status.HTTP_503_SERVICE_UNAVAILABLE)
def create_recommendation(payload: ETFRecommendationRequest):
    # Fail closed until V1 data, selection catalogs, and scoring policy are implemented and approved.
    raise etf_service.recommendation_unavailable()


@router.post("/api/etf/v2-a/news-analysis", status_code=status.HTTP_503_SERVICE_UNAVAILABLE)
def start_v2a_analysis(payload: ETFAnalysisRequest):
    raise etf_service.analysis_unavailable("v2_a")


@router.post("/api/etf/v2-b/risk-analysis", status_code=status.HTTP_503_SERVICE_UNAVAILABLE)
def start_v2b_analysis(payload: ETFAnalysisRequest):
    raise etf_service.analysis_unavailable("v2_b")
