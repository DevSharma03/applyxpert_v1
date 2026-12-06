"""Task-chain router: cache, healthy provider, validate (1 repair), then fall through."""

import time
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any, Literal, Protocol

from app.llm.adapter import OpenAIAdapter, ProviderError, parse_json
from app.llm.cache import Cache, cache_key
from app.llm.config import RouterConfig
from app.llm.logging import CallLogger, CallRecord
from app.llm.schema import Schema, SchemaError
from app.llm.state import RouterState

Messages = list[dict[str, str]]


class AllProvidersFailed(Exception):
    def __init__(self, reasons: dict[str, str]):
        super().__init__(f"no provider produced a valid result: {reasons}")
        self.reasons = reasons


class UnknownTask(KeyError):
    pass


class PiiHook(Protocol):
    """T-012 plugs the scrubber/rehydrator in here. scrub runs before cache+send, restore after."""

    def scrub(self, messages: Messages, policy: str) -> tuple[Messages, Any]: ...
    def restore(self, data: Any, ctx: Any) -> Any: ...


class NoopPii:
    def scrub(self, messages: Messages, policy: str) -> tuple[Messages, Any]:
        return messages, None

    def restore(self, data: Any, ctx: Any) -> Any:
        return data


@dataclass
class LlmRequest:
    task: str
    schema: Schema
    prompt: str | None = None
    messages: Messages | None = None
    cache_key: str | None = (
        None  # caller-supplied identity; replaces the normalized input in the hash
    )
    max_tokens: int = 1024
    pii_policy: Literal["scrub", "local_only", "none"] = "scrub"

    def msgs(self) -> Messages:
        if self.messages:
            return list(self.messages)
        if self.prompt is None:
            raise ValueError("messages or prompt required")
        return [{"role": "user", "content": self.prompt}]


@dataclass
class LlmResult:
    data: Any
    provider: str | None = None
    model: str | None = None
    cached: bool = False
    attempts: list[str] = field(default_factory=list)


class Router:
    def __init__(
        self,
        cfg: RouterConfig,
        state: RouterState,
        cache: Cache,
        adapter: OpenAIAdapter,
        logger: CallLogger,
        pii: PiiHook | None = None,
        clock: Callable[[], float] = time.time,
    ):
        self.cfg, self.state, self.cache, self.adapter, self.logger = (
            cfg,
            state,
            cache,
            adapter,
            logger,
        )
        self.pii: PiiHook = pii or NoopPii()
        self.clock = clock

    async def complete(self, req: LlmRequest) -> LlmResult:
        task = self.cfg.tasks.get(req.task)
        if task is None:
            raise UnknownTask(req.task)
        msgs, ctx = self.pii.scrub(req.msgs(), req.pii_policy)
        ckey = cache_key(req.task, req.cache_key or msgs, req.schema.version)
        if task.cache_ttl_s and (hit := await self.cache.get(ckey)) is not None:
            return LlmResult(self.pii.restore(hit, ctx), cached=True)

        local_only = task.local_only or req.pii_policy == "local_only"
        est = len(str(msgs)) // 4 + req.max_tokens
        why: dict[str, str] = {}
        for ref in task.chain:
            pname, alias = ref.split("/", 1)
            prov, model = self.cfg.providers[pname], self.cfg.providers[pname].models[alias]
            if prov.disabled:
                why[ref] = "disabled"
            elif local_only and not prov.local:
                why[ref] = "local_only"
            elif skip := await self.state.acquire(ref, model, est):
                why[ref] = skip
            else:
                data = await self._attempt(ref, pname, prov, model, msgs, req, est, why)
                if data is not None:
                    if task.cache_ttl_s:
                        await self.cache.set(ckey, data, task.cache_ttl_s)
                    return LlmResult(
                        self.pii.restore(data, ctx), pname, model.id, attempts=list(why)
                    )
        raise AllProvidersFailed(why)

    async def _attempt(self, ref, pname, prov, model, msgs, req, est, why) -> Any | None:
        """One provider: call, validate, one repair retry. None means fall through."""
        for repair in (False, True):
            t0 = time.monotonic()
            try:
                c = await self.adapter.chat(prov, model, msgs, req.schema, req.max_tokens)
            except ProviderError as e:
                await self.state.failure(ref, e.kind, e.retry_after)
                await self._log(pname, model.id, req.task, 0, 0, t0, "error", e.kind)
                why[ref] = e.kind
                return None
            await self.state.success(ref)
            try:
                data = req.schema.validate(parse_json(c.text))
            except ValueError as e:  # JSONDecodeError and SchemaError are both ValueErrors
                err = str(e) if isinstance(e, SchemaError) else "output was not valid JSON"
                fb = "invalid_output" if repair else None
                await self._log(
                    pname, model.id, req.task, c.tokens_in, c.tokens_out, t0, "invalid", fb
                )
                if repair:
                    why[ref] = "invalid_output"
                    return None
                msgs = [
                    *msgs,
                    {"role": "assistant", "content": c.text[:4000]},
                    {
                        "role": "user",
                        "content": f"Your reply failed validation: {err}. "
                        "Reply again with only the corrected JSON.",
                    },
                ]
                if await self.state.acquire(ref, model, est):
                    why[ref] = "rate"
                    return None
                continue
            await self._log(pname, model.id, req.task, c.tokens_in, c.tokens_out, t0, "ok", None)
            return data
        return None

    async def _log(self, provider, model, task, tin, tout, t0, outcome, fb) -> None:
        await self.logger.record(
            CallRecord(
                provider, model, task, tin, tout, int((time.monotonic() - t0) * 1000), outcome, fb
            )
        )
