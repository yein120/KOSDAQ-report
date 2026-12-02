from datetime import datetime, timezone
import os

from app.api.errors import AppError


def service_status() -> dict:
    key_status = {
        "KRX_AUTH_KEY": bool(os.getenv("KRX_AUTH_KEY", "").strip()),
        "NEWS_API_KEY": bool(os.getenv("NEWS_API_KEY", "").strip()),
        "DECISIONS_API_KEY": bool(os.getenv("DECISIONS_API_KEY", "").strip()),
        "COMPANY_DATA_API_KEY": bool(os.getenv("COMPANY_DATA_API_KEY", "").strip()),
    }
    return {
        "service": "domestic_equity_etf",
        "recommendation_available": False,
        "checked_at": datetime.now(timezone.utc),
        "stages": [
            {
                "stage": "v1",
                "status": "not_implemented",
                "title": "V1 후보 추천",
                "reasons": [
                    "V1 추천 계산 API가 이 앱에 구현되어 있지 않습니다.",
                    "KRX 자료 연결 구현과 승인된 선택지·평가 기준이 준비되지 않았습니다.",
                ],
                "credentials": [{"name": "KRX_AUTH_KEY", "configured": key_status["KRX_AUTH_KEY"]}],
            },
            {
                "stage": "v2_a",
                "status": "blocked",
                "title": "V2-A 상품 뉴스",
                "reasons": [
                    "읽어올 V1 후보 결과가 없습니다.",
                    "뉴스 검색 및 Decisions API 연결이 구현·검증되지 않았습니다.",
                ],
                "credentials": [
                    {"name": "NEWS_API_KEY", "configured": key_status["NEWS_API_KEY"]},
                    {"name": "DECISIONS_API_KEY", "configured": key_status["DECISIONS_API_KEY"]},
                ],
            },
            {
                "stage": "v2_b",
                "status": "blocked",
                "title": "V2-B 편입기업 위험 분석",
                "reasons": [
                    "공식 ETF 편입내역·기업 자료 연결이 구현·검증되지 않았습니다.",
                    "승인된 기업 지표·위험 계산 기준이 설정되어 있지 않습니다.",
                    "전 구성 자산과 모든 편입기업을 검증할 수 없어 V2-B 추천을 생성하지 않습니다.",
                ],
                "credentials": [
                    {"name": "COMPANY_DATA_API_KEY", "configured": key_status["COMPANY_DATA_API_KEY"]},
                    {"name": "NEWS_API_KEY", "configured": key_status["NEWS_API_KEY"]},
                    {"name": "DECISIONS_API_KEY", "configured": key_status["DECISIONS_API_KEY"]},
                ],
            },
        ],
    }


def recommendation_unavailable() -> AppError:
    return AppError(
        503,
        "ETF_RECOMMENDATION_UNAVAILABLE",
        "공식 자료 연결과 추천 기준 검증이 완료되지 않아 추천을 실행하지 않았습니다.",
    )


def analysis_unavailable(stage: str) -> AppError:
    if stage == "v2_a":
        message = "V1 후보와 승인된 뉴스·판정 연결이 준비되지 않아 V2-A 분석을 실행하지 않았습니다."
    else:
        message = "공식 편입내역과 기업 분석 자료가 준비되지 않아 V2-B 분석을 실행하지 않았습니다."
    return AppError(503, "ETF_ANALYSIS_UNAVAILABLE", message)
