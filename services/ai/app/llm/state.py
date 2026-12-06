"""Redis router state: RPM/TPM windows, daily counters, cooldown, breaker (injected clock).

shortcut: fixed one-minute windows instead of a true token bucket and non-atomic read-then-write;
fine for one ai replica, move to a Lua script if we ever scale out.
"""

import time
from collections.abc import Callable
from datetime import UTC, datetime

from redis.asyncio import Redis

from app.llm.config import Defaults, ModelCfg


class RouterState:
    def __init__(self, redis: Redis, defaults: Defaults, clock: Callable[[], float] = time.time):
        self.r, self.d, self.clock = redis, defaults, clock

    def _day(self) -> str:
        return datetime.fromtimestamp(self.clock(), UTC).strftime("%Y%m%d")

    async def _breaker(self, k: str) -> str:
        h = await self.r.hgetall(f"llm:brk:{k}")
        if int(h.get("fails", 0)) < self.d.breaker_failures:
            return "closed"
        if self.clock() - float(h["opened_at"]) < self.d.breaker_reset_s:
            return "open"
        if self.clock() - float(h.get("probe_at", 0)) < self.d.breaker_reset_s:
            return "open"  # a probe is already in flight / recently failed
        return "half_open"

    async def status(self, k: str, rpd: int | None) -> str:
        """ok | cooling | quota | breaker (read-only; also feeds /v1/llm/health in T-011)."""
        if float(await self.r.get(f"llm:cool:{k}") or 0) > self.clock():
            return "cooling"
        if await self._breaker(k) == "open":
            return "breaker"
        if rpd is not None and int(await self.r.get(f"llm:day:{k}:{self._day()}") or 0) >= rpd:
            return "quota"
        return "ok"

    async def acquire(self, k: str, m: ModelCfg, est_tokens: int) -> str | None:
        """Reserve one request. Returns None if granted, else the skip reason."""
        if (s := await self.status(k, m.rpd)) != "ok":
            return s
        minute = int(self.clock() // 60)
        rk, tk = f"llm:rpm:{k}:{minute}", f"llm:tpm:{k}:{minute}"
        if m.rpm is not None and int(await self.r.get(rk) or 0) >= m.rpm:
            return "rate"
        if m.tpm is not None and int(await self.r.get(tk) or 0) + est_tokens > m.tpm:
            return "rate"
        await self.r.incr(rk)
        await self.r.expire(rk, 120)
        await self.r.incrby(tk, est_tokens)
        await self.r.expire(tk, 120)
        dk = f"llm:day:{k}:{self._day()}"
        await self.r.incr(dk)
        await self.r.expire(dk, 172800)
        if await self._breaker(k) == "half_open":
            await self.r.hset(f"llm:brk:{k}", "probe_at", self.clock())
        return None

    async def success(self, k: str) -> None:
        await self.r.delete(f"llm:brk:{k}")

    async def failure(self, k: str, kind: str, retry_after: float | None = None) -> None:
        now = self.clock()
        if kind == "rate_limited":
            wait = min(retry_after if retry_after is not None else self.d.cooldown_s, 3600)
            await self.r.set(f"llm:cool:{k}", now + wait)
            return
        if kind == "bad_request":  # our request is wrong, not the provider's health
            return
        if kind == "auth":
            await self.r.set(f"llm:cool:{k}", now + 3600)
            return
        h = await self.r.hgetall(f"llm:brk:{k}")
        fails = int(h.get("fails", 0)) + 1
        await self.r.hset(
            f"llm:brk:{k}", mapping={"fails": fails, "opened_at": now, "probe_at": now}
        )
