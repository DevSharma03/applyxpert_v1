import json

import fakeredis.aioredis
import httpx2
import pytest

from app.llm.adapter import OpenAIAdapter
from app.llm.cache import Cache
from app.llm.config import RouterConfig
from app.llm.logging import CallLogger
from app.llm.router import Router
from app.llm.state import RouterState


@pytest.fixture
def anyio_backend():
    return "asyncio"


class Clock:
    def __init__(self) -> None:
        self.t = 1_000_000.0

    def __call__(self) -> float:
        return self.t


def completion(content, tin=10, tout=5):
    if not isinstance(content, str):
        content = json.dumps(content)
    return httpx2.Response(
        200,
        json={
            "choices": [{"message": {"content": content}}],
            "usage": {"prompt_tokens": tin, "completion_tokens": tout},
        },
    )


class Sink:
    def __init__(self) -> None:
        self.batches: list[list] = []

    async def emit(self, records):
        self.batches.append(list(records))

    @property
    def records(self):
        return [r for b in self.batches for r in b]


class Env:
    """Router wired to scripted mock providers; `script[host]` is a list of responses."""

    def __init__(self, **cfg_over) -> None:
        self.clock = Clock()
        self.redis = fakeredis.aioredis.FakeRedis(decode_responses=True)
        self.script: dict[str, list] = {"a.test": [], "b.test": []}
        self.calls: list[tuple[str, dict]] = []
        self.sink = Sink()
        model = {"id": "m", "rpm": None, "json_schema": True}
        cfg = RouterConfig.model_validate(
            {
                "defaults": {"breaker_failures": 2, "breaker_reset_s": 30, "cooldown_s": 60},
                "providers": {
                    "a": {"base_url": "http://a.test/v1", "models": {"m": model}},
                    "b": {
                        "base_url": "http://b.test/v1",
                        "models": {"m": {**model, "json_schema": False}},
                    },
                    "loc": {
                        "base_url": "http://loc.test/v1",
                        "local": True,
                        "models": {"m": model},
                    },
                },
                "tasks": {
                    "t": {"chain": ["a/m", "b/m"], "cache_ttl_s": 100},
                    "nocache": {"chain": ["a/m", "b/m"]},
                    "priv": {"chain": ["a/m", "loc/m"], "local_only": True},
                },
                **cfg_over,
            }
        )
        self.script["loc.test"] = []
        client = httpx2.AsyncClient(transport=httpx2.MockTransport(self._handle))
        self.logger = CallLogger(self.sink, batch_size=100)
        self.router = Router(
            cfg,
            RouterState(self.redis, cfg.defaults, self.clock),
            Cache(self.redis),
            OpenAIAdapter(client),
            self.logger,
            clock=self.clock,
        )

    def _handle(self, req: httpx2.Request) -> httpx2.Response:
        self.calls.append((req.url.host, json.loads(req.content)))
        return self.script[req.url.host].pop(0)

    def hosts(self) -> list[str]:
        return [h for h, _ in self.calls]


@pytest.fixture
def env():
    return Env()
