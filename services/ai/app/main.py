import logging
import uuid

from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.auth import require_service_token
from app.core.config import get_settings
from app.core.logging import request_id_var, setup_logging
from app.llm.factory import build_router
from app.routers import health, llm, ping

PROBLEM = "application/problem+json"
CODES = {
    400: "bad_request",
    401: "unauthorized",
    403: "forbidden",
    404: "not_found",
    503: "llm_unavailable",
}
access = logging.getLogger("app.access")


def problem(status: int, title: str, code: str, detail: str | None = None, **kw) -> JSONResponse:
    body = {
        "type": "about:blank",
        "title": title,
        "status": status,
        "code": code,
        "request_id": request_id_var.get(),
    }
    if detail:
        body["detail"] = detail
    return JSONResponse(body, status_code=status, media_type=PROBLEM, **kw)


def create_app() -> FastAPI:
    settings = get_settings()
    setup_logging(settings.log_level)
    app = FastAPI(title="ApplyXpert AI", docs_url=None, redoc_url=None)
    app.state.llm_router = build_router(settings)

    @app.middleware("http")
    async def request_context(request: Request, call_next):
        rid = request.headers.get("x-request-id") or uuid.uuid4().hex
        request_id_var.set(rid)
        try:
            resp = await call_next(request)
        except Exception:
            access.exception("unhandled error")
            resp = problem(500, "Internal Server Error", "internal_error")
        resp.headers["x-request-id"] = rid
        access.info("%s %s %s", request.method, request.url.path, resp.status_code)
        return resp

    @app.exception_handler(StarletteHTTPException)
    async def http_exc(_: Request, exc: StarletteHTTPException):
        return problem(
            exc.status_code,
            "Unauthorized" if exc.status_code == 401 else str(exc.detail),
            CODES.get(exc.status_code, "error"),
            str(exc.detail),
            headers=getattr(exc, "headers", None),
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exc(_: Request, exc: RequestValidationError):
        # only loc/msg: pydantic "input" could echo user content
        errs = "; ".join(f"{'.'.join(map(str, e['loc']))}: {e['msg']}" for e in exc.errors())
        return problem(422, "Validation failed", "validation_error", errs)

    app.include_router(health.router)
    app.include_router(ping.router, prefix="/v1", dependencies=[Depends(require_service_token)])
    app.include_router(llm.router, prefix="/v1", dependencies=[Depends(require_service_token)])
    return app
