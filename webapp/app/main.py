import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from app.api.errors import AppError
from app.api.routes import dashboard, etf, pages, projects, tasks
from app.core.config import APP_DIR
from app.db.connection import initialize_database

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI):
    initialize_database()
    yield


app = FastAPI(title="ETF Insight and Project Manager API", version="0.1.0", lifespan=lifespan)
app.mount("/static", StaticFiles(directory=APP_DIR / "static"), name="static")


@app.exception_handler(AppError)
async def app_error_handler(_: Request, exc: AppError):
    return JSONResponse(status_code=exc.status_code, content={"error": {
        "code": exc.code, "message": exc.message, "field_errors": exc.field_errors,
    }})


@app.exception_handler(RequestValidationError)
async def validation_error_handler(_: Request, exc: RequestValidationError):
    field_errors = {}
    for error in exc.errors():
        location = ".".join(str(part) for part in error.get("loc", ())[1:]) or "request"
        field_errors.setdefault(location, error["msg"])
    return JSONResponse(status_code=422, content={"error": {
        "code": "VALIDATION_ERROR", "message": "입력값을 확인해 주세요.", "field_errors": field_errors,
    }})


@app.exception_handler(Exception)
async def unexpected_error_handler(_: Request, exc: Exception):
    logger.exception("Unhandled application error", exc_info=exc)
    return JSONResponse(status_code=500, content={"error": {
        "code": "INTERNAL_ERROR", "message": "요청을 처리하지 못했습니다.", "field_errors": {},
    }})


@app.get("/health", tags=["system"])
def health():
    return {"status": "ok"}


app.include_router(projects.router, prefix="/api/v1")
app.include_router(tasks.router, prefix="/api/v1")
app.include_router(dashboard.router, prefix="/api/v1")
app.include_router(pages.router)
app.include_router(etf.router)
