from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes.news import router as news_router
from app.api.routes.kosdaq import router as kosdaq_router
from app.api.routes.recommendations import router as recommendations_router
from app.core.config import frontend_origin


app = FastAPI(title="KOSDAQ Industry Explorer V1 API")
allowed_frontend_origin = frontend_origin()
app.add_middleware(
    CORSMiddleware,
    allow_origins=[allowed_frontend_origin] if allowed_frontend_origin else [],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)
app.include_router(kosdaq_router, prefix="/api/v1")
app.include_router(recommendations_router, prefix="/api/v1")
app.include_router(news_router, prefix="/api/v1")


@app.get("/health", tags=["system"])
def health() -> dict[str, str]:
    return {"status": "ok"}
