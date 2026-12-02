from pathlib import Path
import os
from dotenv import load_dotenv


APP_DIR = Path(__file__).resolve().parents[1]
WEBAPP_DIR = APP_DIR.parent
DEFAULT_DATABASE_PATH = WEBAPP_DIR / "data" / "project_manager.db"
load_dotenv(WEBAPP_DIR / ".env")


def database_path() -> Path:
    configured = os.getenv("DATABASE_PATH")
    path = Path(configured).expanduser() if configured else DEFAULT_DATABASE_PATH
    if not path.is_absolute():
        path = (WEBAPP_DIR / path).resolve()
    return path
