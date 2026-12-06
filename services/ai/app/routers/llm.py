from typing import Annotated, Any, Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.llm.router import AllProvidersFailed, LlmRequest, UnknownTask
from app.llm.schema import Schema

router = APIRouter(prefix="/llm")


class Message(BaseModel):
    role: Literal["system", "user", "assistant"]
    content: Annotated[str, Field(max_length=100_000)]


class CompleteIn(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    task: str
    messages: list[Message] | None = None
    prompt: str | None = Field(None, max_length=100_000)
    json_schema: dict[str, Any] = Field(alias="schema")
    schema_version: str = "1"
    cache_key: str | None = Field(None, max_length=256)
    max_tokens: int = Field(1024, ge=1, le=8192)
    pii_policy: Literal["scrub", "local_only", "none"] = "scrub"

    @model_validator(mode="after")
    def _one_input(self) -> "CompleteIn":
        if bool(self.messages) == (self.prompt is not None):
            raise ValueError("provide exactly one of messages or prompt")
        return self


class CompleteOut(BaseModel):
    data: Any
    provider: str | None
    model: str | None
    cached: bool


@router.post("/complete")
async def complete(body: CompleteIn, request: Request) -> CompleteOut:
    r = getattr(request.app.state, "llm_router", None)
    if r is None:
        raise HTTPException(503, "LLM router not configured")
    try:
        schema = Schema.from_json(body.json_schema, body.schema_version)
    except Exception:
        raise HTTPException(422, "schema is not a valid JSON Schema") from None
    req = LlmRequest(
        task=body.task,
        schema=schema,
        prompt=body.prompt,
        messages=[m.model_dump() for m in body.messages] if body.messages else None,
        cache_key=body.cache_key,
        max_tokens=body.max_tokens,
        pii_policy=body.pii_policy,
    )
    try:
        res = await r.complete(req)
    except UnknownTask:
        raise HTTPException(422, f"unknown task: {body.task}") from None
    except AllProvidersFailed as e:
        # reasons are per-provider skip/failure kinds, no content
        raise HTTPException(503, f"no LLM provider available: {e.reasons}") from None
    return CompleteOut(data=res.data, provider=res.provider, model=res.model, cached=res.cached)
