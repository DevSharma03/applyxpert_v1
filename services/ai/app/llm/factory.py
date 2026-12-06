import logging
from pathlib import Path

import httpx2
from redis.asyncio import Redis

from app.core.config import Settings
from app.llm.adapter import OpenAIAdapter
from app.llm.cache import Cache
from app.llm.config import load_config
from app.llm.logging import CallLogger
from app.llm.router import Router
from app.llm.state import RouterState

log = logging.getLogger("app.llm")


def build_router(s: Settings) -> Router | None:
    """None when the providers file is absent (endpoint then answers 503 llm_not_configured)."""
    if not Path(s.llm_providers_path).is_file():
        log.warning("llm providers file not found: %s", s.llm_providers_path)
        return None
    cfg = load_config(s.llm_providers_path)  # invalid file aborts boot
    pw = s.redis_password.get_secret_value() if s.redis_password else None
    redis = Redis.from_url(s.redis_url, password=pw, decode_responses=True)  # lazy connect
    adapter = OpenAIAdapter(httpx2.AsyncClient(), cfg.defaults.timeout_s)
    return Router(cfg, RouterState(redis, cfg.defaults), Cache(redis), adapter, CallLogger())
