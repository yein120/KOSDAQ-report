from fastapi import APIRouter, Request
from fastapi.responses import HTMLResponse, RedirectResponse
from fastapi.templating import Jinja2Templates
from app.core.config import APP_DIR


router = APIRouter(include_in_schema=False)
templates = Jinja2Templates(directory=APP_DIR / "templates")


def render(request: Request, page: str, title: str):
    return templates.TemplateResponse(
        request=request,
        name=f"{page}.html",
        context={"page": page, "title": title},
    )


@router.get("/")
def home_page():
    return RedirectResponse(url="/etf", status_code=307)


@router.get("/workspace", response_class=HTMLResponse)
def dashboard_page(request: Request):
    return render(request, "dashboard", "대시보드")


@router.get("/projects", response_class=HTMLResponse)
def projects_page(request: Request):
    return render(request, "projects", "프로젝트")


@router.get("/tasks", response_class=HTMLResponse)
def tasks_page(request: Request):
    return render(request, "tasks", "작업")


@router.get("/schedule", response_class=HTMLResponse)
def schedule_page(request: Request):
    return render(request, "schedule", "일정")
