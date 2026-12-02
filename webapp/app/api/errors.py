class AppError(Exception):
    def __init__(self, status_code: int, code: str, message: str, field_errors: dict | None = None):
        self.status_code = status_code
        self.code = code
        self.message = message
        self.field_errors = field_errors or {}
        super().__init__(message)


def not_found(code: str, message: str) -> AppError:
    return AppError(404, code, message)


def storage_error() -> AppError:
    return AppError(500, "STORAGE_ERROR", "데이터를 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.")
