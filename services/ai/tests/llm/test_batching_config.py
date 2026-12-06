import json
from pathlib import Path

import pytest

from app.llm.batching import chunk_items, complete_batch
from app.llm.config import load_config
from app.llm.schema import Schema
from tests.llm.conftest import completion

pytestmark = pytest.mark.anyio
ITEM = Schema.from_json(
    {"type": "object", "required": ["a"], "properties": {"a": {"type": "string"}}}
)


def test_chunking_by_budget():
    items = [{"id": str(i), "q": "x" * 40} for i in range(5)]  # ~14 tokens each
    chunks = chunk_items(items, budget_tokens=40)
    assert [len(c) for c in chunks] == [2, 2, 1]
    assert chunk_items([{"id": "big", "q": "y" * 400}], 40) == [[{"id": "big", "q": "y" * 400}]]


async def test_batch_roundtrip_and_id_check(env):
    items = [{"id": "1", "q": "q1"}, {"id": "2", "q": "q2"}]
    env.script["a.test"] = [completion({"1": {"a": "A"}, "2": {"a": "B"}})]
    out = await complete_batch(
        env.router,
        task="nocache",
        instruction="answer",
        items=items,
        item_schema=ITEM,
        budget_tokens=1000,
    )
    assert out == {"1": {"a": "A"}, "2": {"a": "B"}} and len(env.calls) == 1
    # missing id -> repair retry
    env.script["a.test"] = [
        completion({"1": {"a": "A"}}),
        completion({"1": {"a": "A"}, "2": {"a": "B"}}),
    ]
    out = await complete_batch(
        env.router,
        task="nocache",
        instruction="answer",
        items=items,
        item_schema=ITEM,
        budget_tokens=1000,
    )
    assert set(out) == {"1", "2"} and len(env.calls) == 3


def test_repo_yaml_loads():
    cfg = load_config(Path(__file__).parents[3].parent / "infra" / "llm-providers.yaml")
    assert cfg.tasks["example"].chain == ["mock/fast"] and not cfg.providers["mock"].disabled


def test_unknown_chain_entry_rejected():
    from app.llm.config import RouterConfig

    with pytest.raises(ValueError):
        RouterConfig.model_validate({"providers": {}, "tasks": {"t": {"chain": ["x/y"]}}})


def test_missing_key_disables(monkeypatch):
    from app.llm.config import ProviderCfg

    monkeypatch.delenv("NOPE_KEY", raising=False)
    p = ProviderCfg(base_url="http://x", key_env="NOPE_KEY", models={})
    assert p.disabled
    monkeypatch.setenv("NOPE_KEY", "k")
    assert not p.disabled
    _ = json
