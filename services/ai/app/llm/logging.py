"""Call metadata log (never prompt bodies), buffered and flushed in batches to a pluggable sink."""

import asyncio
import logging
from dataclasses import asdict, dataclass
from typing import Protocol

log = logging.getLogger("app.llm.calls")


@dataclass
class CallRecord:
    provider: str
    model: str
    task: str
    tokens_in: int
    tokens_out: int
    latency_ms: int
    outcome: str  # ok | invalid | error
    fallback_reason: str | None = None


class Sink(Protocol):
    async def emit(self, records: list[CallRecord]) -> None: ...


class LoggerSink:
    """Default sink. T-013 adds an ApiSink posting to api /internal/llm-calls."""

    async def emit(self, records: list[CallRecord]) -> None:
        for r in records:
            log.info("llm_call", extra={"llm": asdict(r)})


class CallLogger:
    def __init__(self, sink: Sink | None = None, batch_size: int = 20):
        self.sink, self.batch_size = sink or LoggerSink(), batch_size
        self.pending: list[CallRecord] = []

    async def record(self, rec: CallRecord) -> None:
        self.pending.append(rec)
        if len(self.pending) >= self.batch_size:
            await self.flush()

    async def flush(self) -> None:
        batch, self.pending = self.pending, []
        if not batch:
            return
        try:
            await self.sink.emit(batch)
        except Exception:
            log.exception("llm call-log flush failed; records dropped")

    async def run_periodic(self, interval_s: float = 5) -> None:
        while True:
            await asyncio.sleep(interval_s)
            await self.flush()
