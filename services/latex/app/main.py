import asyncio
import hmac
import json
import os
from concurrent.futures import ThreadPoolExecutor

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, ValidationError

from app.compiler import CompileError, compile_pdf
from app.scan import scan

MAX_BODY = 1024 * 1024
_pool = ThreadPoolExecutor(max_workers=2)  # 512 MB container: at most 2 concurrent compiles


class CompileReq(BaseModel):
    tex: str
    files: dict[str, str] = {}


def problem(status: int, title: str, extra: dict | None = None, headers: dict | None = None) -> JSONResponse:
    return JSONResponse(
        {"type": "about:blank", "title": title, "status": status, **(extra or {})},
        status_code=status,
        media_type="application/problem+json",
        headers=headers,
    )


def create_app() -> FastAPI:
    token = os.environ.get("LATEX_SERVICE_TOKEN", "")
    if len(token) < 16:
        raise RuntimeError("LATEX_SERVICE_TOKEN missing or too short (run pnpm gen:secrets)")
    app = FastAPI(title="latex", docs_url=None, redoc_url=None, openapi_url=None)

    @app.get("/healthz")
    def healthz() -> dict:
        return {"status": "ok"}

    @app.post("/v1/compile")
    async def compile_(request: Request) -> Response:
        auth = request.headers.get("authorization", "")
        bearer = auth[7:] if auth.lower().startswith("bearer ") else ""
        # valid if EITHER header matches; both are always compared (no short-circuit on the first)
        ok = [hmac.compare_digest(g.encode(), token.encode()) for g in (request.headers.get("x-service-token", ""), bearer)]
        if not any(ok):
            return problem(401, "Invalid or missing service token", headers={"WWW-Authenticate": "Bearer"})
        try:
            length = int(request.headers.get("content-length") or 0)
        except ValueError:
            return problem(400, "Invalid Content-Length")
        if length > MAX_BODY:
            return problem(413, "Request too large")
        body = b""
        async for chunk in request.stream():
            body += chunk
            if len(body) > MAX_BODY:
                return problem(413, "Request too large")
        try:
            req = CompileReq.model_validate(json.loads(body))
        except (ValueError, ValidationError):
            return problem(422, "Invalid body")
        names = frozenset(n.removesuffix(".tex") for n in req.files)
        reason = next((r for t in (req.tex, *req.files.values()) if (r := scan(t, names))), None)
        if reason:
            return problem(422, "Blocked by sandbox policy", {"detail": reason})
        try:
            pdf = await asyncio.get_running_loop().run_in_executor(_pool, compile_pdf, req.tex, req.files)
        except CompileError as e:
            return problem(e.status, "Compile failed", {"detail": e.detail})
        return Response(pdf, media_type="application/pdf")

    return app
