"""Response cache: sha256(task + normalized_input + schema_version) in Redis with per-task TTL."""

import hashlib
import json
import re
from typing import Any

from redis.asyncio import Redis


def normalize(obj: Any) -> str:
    def walk(o: Any) -> Any:
        if isinstance(o, str):
            return re.sub(r"\s+", " ", o).strip()
        if isinstance(o, list):
            return [walk(x) for x in o]
        if isinstance(o, dict):
            return {k: walk(v) for k, v in o.items()}
        return o

    return json.dumps(walk(obj), sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def cache_key(task: str, inp: Any, schema_version: str) -> str:
    raw = f"{task}\x00{normalize(inp)}\x00{schema_version}"
    return "llm:cache:" + hashlib.sha256(raw.encode()).hexdigest()


class Cache:
    def __init__(self, redis: Redis):
        self.redis = redis

    async def get(self, key: str) -> Any | None:
        raw = await self.redis.get(key)
        return None if raw is None else json.loads(raw)

    async def set(self, key: str, value: Any, ttl_s: int) -> None:
        if ttl_s > 0:
            await self.redis.set(key, json.dumps(value), ex=ttl_s)
