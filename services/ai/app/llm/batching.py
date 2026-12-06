"""Batching contract: items [{id,...}] in, {id: result} out; chunked by token budget."""

import json
from typing import Any

from app.llm.router import LlmRequest, Router
from app.llm.schema import Schema


def _tokens(x: Any) -> int:
    return len(json.dumps(x)) // 4 + 1  # rough: 4 chars per token


def chunk_items(items: list[dict], budget_tokens: int) -> list[list[dict]]:
    """Greedy; an item larger than the budget gets its own chunk."""
    chunks: list[list[dict]] = []
    used = 0
    for it in items:
        n = _tokens(it)
        if not chunks or used + n > budget_tokens:
            chunks.append([])
            used = 0
        chunks[-1].append(it)
        used += n
    return chunks


async def complete_batch(
    router: Router,
    *,
    task: str,
    instruction: str,
    items: list[dict],
    item_schema: Schema,
    budget_tokens: int = 3000,
    max_tokens: int = 2048,
    pii_policy: str = "scrub",
) -> dict[str, Any]:
    ids = [str(i["id"]) for i in items]
    if len(set(ids)) != len(ids):
        raise ValueError("duplicate item ids")
    out: dict[str, Any] = {}
    for chunk in chunk_items(items, budget_tokens):
        cids = [str(i["id"]) for i in chunk]
        schema = Schema.from_json(
            {
                "type": "object",
                "properties": {i: item_schema.json_schema for i in cids},
                "required": cids,
                "additionalProperties": False,
            },
            f"batch:{item_schema.version}",
        )
        msgs = [
            {"role": "system", "content": f"{instruction}\nReturn a JSON object keyed by item id."},
            {"role": "user", "content": json.dumps(chunk, ensure_ascii=False)},
        ]
        res = await router.complete(
            LlmRequest(
                task=task,
                messages=msgs,
                schema=schema,
                max_tokens=max_tokens,
                pii_policy=pii_policy,
            )  # type: ignore[arg-type]
        )
        out.update(res.data)
    return out
