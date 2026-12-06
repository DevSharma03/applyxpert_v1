"""OpenAI-compatible chat-completions client (plain httpx2: no SDK needed for one endpoint)."""

import json
import re
from dataclasses import dataclass
from typing import Any

import httpx2

from app.llm.config import ModelCfg, ProviderCfg
from app.llm.schema import Schema


class ProviderError(Exception):
    """kind: rate_limited | server | auth | bad_request | timeout | network | bad_response"""

    def __init__(self, kind: str, retry_after: float | None = None):
        super().__init__(kind)
        self.kind, self.retry_after = kind, retry_after


@dataclass
class Completion:
    text: str
    tokens_in: int
    tokens_out: int


_FENCE = re.compile(r"^```(?:json)?\s*|\s*```$")


def parse_json(text: str) -> Any:
    return json.loads(_FENCE.sub("", text.strip()))


class OpenAIAdapter:
    def __init__(self, client: httpx2.AsyncClient, timeout_s: float = 30):
        self.client, self.timeout_s = client, timeout_s

    async def chat(
        self,
        prov: ProviderCfg,
        model: ModelCfg,
        messages: list[dict[str, str]],
        schema: Schema,
        max_tokens: int,
    ) -> Completion:
        if model.json_schema:
            rf: dict[str, Any] = {
                "type": "json_schema",
                "json_schema": {"name": "result", "schema": schema.json_schema, "strict": True},
            }
        else:  # JSON mode: schema goes in the prompt instead
            rf = {"type": "json_object"}
            messages = [
                {
                    "role": "system",
                    "content": "Reply with one JSON object matching this JSON schema: "
                    + json.dumps(schema.json_schema),
                },
                *messages,
            ]
        headers = {"Authorization": f"Bearer {key}"} if (key := prov.api_key()) else {}
        body = {
            "model": model.id,
            "messages": messages,
            "max_tokens": max_tokens,
            "response_format": rf,
        }
        try:
            r = await self.client.post(
                f"{prov.base_url.rstrip('/')}/chat/completions",
                json=body,
                headers=headers,
                timeout=self.timeout_s,
            )
        except httpx2.TimeoutException:
            raise ProviderError("timeout") from None
        except httpx2.HTTPError:
            raise ProviderError("network") from None
        if r.status_code == 429:
            ra = r.headers.get("retry-after", "")
            raise ProviderError(
                "rate_limited", float(ra) if ra.replace(".", "", 1).isdigit() else None
            )
        if r.status_code in (401, 403):
            raise ProviderError("auth")
        if r.status_code >= 500:
            raise ProviderError("server")
        if r.status_code >= 400:
            raise ProviderError("bad_request")
        try:
            data = r.json()
            usage = data.get("usage") or {}
            return Completion(
                data["choices"][0]["message"]["content"] or "",
                int(usage.get("prompt_tokens", 0)),
                int(usage.get("completion_tokens", 0)),
            )
        except (ValueError, KeyError, IndexError, TypeError, AttributeError):
            raise ProviderError("bad_response") from None
