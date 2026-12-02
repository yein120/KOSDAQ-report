from fastapi import APIRouter, HTTPException

from app.api.schemas.kosdaq import KOSDAQRecommendationRequest
from app.api.schemas.news import KOSDAQStockNewsResponse
from app.providers.naver_news_client import NaverNewsClient, NaverNewsError
from app.providers.opendart_client import opendart_client
from app.providers.krx_client import KRXProviderError
from app.services.kosdaq_service import KOSDAQService


router = APIRouter(prefix="/kosdaq", tags=["KOSDAQ V1"])
service = KOSDAQService()
news_client = NaverNewsClient()


def _call(operation):
    try:
        return operation()
    except KRXProviderError as exc:
        code = exc.code
        status_code = 503 if code == "KRX_CREDENTIALS_MISSING" else 502
        raise HTTPException(status_code=status_code, detail={
            "code": code, "message": exc.message, "retryable": exc.retryable,
        }) from None


@router.get("/catalog", summary="V1 산업 분류와 투자성향")
def catalog():
    return service.catalog()


@router.get("/overview", summary="KOSDAQ 지수와 시장 현황")
def overview():
    return _call(service.overview)


@router.get("/stocks", summary="기준일 현재 KOSDAQ 종목 목록")
def stocks():
    return _call(service.stocks)


def _attach_dart_identity(candidate: dict) -> dict:
    corp_code, identity_status = opendart_client.lookup_stock_code(candidate.get("code", ""))
    candidate["dart_corp_code"] = corp_code
    candidate["dart_identity_status"] = identity_status
    return candidate


@router.post("/recommendations", summary="산업·종목 선택과 성향별 후보 순위")
def recommendations(payload: KOSDAQRecommendationRequest):
    result = _call(lambda: service.recommend(payload.model_dump()))
    for candidate in result.get("candidates", []):
        _attach_dart_identity(candidate)
    return result



@router.get("/stocks/{stock_code}/news", response_model=KOSDAQStockNewsResponse, summary="V1 KOSDAQ 추천 후보별 네이버 뉴스")
def stock_news(stock_code: str):
    stock_data = _call(service.stocks)
    candidate = next(
        (item for item in stock_data.get("stocks", []) if item.get("code") == stock_code),
        None,
    )
    if candidate is None:
        raise HTTPException(
            status_code=404,
            detail={"code": "STOCK_NOT_FOUND", "message": "현재 KOSDAQ 종목 목록에서 후보를 찾을 수 없습니다."},
        )

    corp_code, dart_identity_status = opendart_client.lookup_stock_code(stock_code)

    try:
        search_result = news_client.search(candidate["name"])
    except NaverNewsError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail={"code": exc.code, "message": exc.message},
        ) from None

    items = search_result["items"]
    return KOSDAQStockNewsResponse(
        stock_code=stock_code,
        official_name=candidate["name"],
        dart_corp_code=corp_code,
        dart_identity_status=dart_identity_status,
        status="completed" if items else "no_results",
        last_build_date=search_result["last_build_date"],
        received_at=search_result["received_at"],
        total=search_result["total"],
        items=items,
    )


@router.get("/stocks/{stock_code}/financials", summary="OpenDART 기업 재무 건전성 참고 분석")
def stock_financials(stock_code: str):
    from app.services.opendart_financial_service import opendart_financial_service
    result = opendart_financial_service.get(stock_code)
    if result["status"] == "invalid_stock_code":
        raise HTTPException(status_code=400, detail={"code": "INVALID_STOCK_CODE", "message": "6자리 종목코드를 확인해 주세요."})
    return result
