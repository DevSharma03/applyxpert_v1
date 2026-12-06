import httpx2
import pytest

from app.llm.router import AllProvidersFailed, LlmRequest
from app.llm.schema import Schema
from tests.llm.conftest import completion

pytestmark = pytest.mark.anyio

SCHEMA = Schema.from_json(
    {"type": "object", "required": ["x"], "properties": {"x": {"type": "integer"}}}
)


def req(task="t", **kw):
    return LlmRequest(task=task, prompt="hi", schema=SCHEMA, **kw)


async def test_ok_and_response_format(env):
    env.script["a.test"] = [completion({"x": 1})]
    r = await env.router.complete(req())
    assert r.data == {"x": 1} and r.provider == "a" and not r.cached
    body = env.calls[0][1]
    assert body["response_format"]["type"] == "json_schema" and body["model"] == "m"


async def test_json_mode_fallback_adds_schema_prompt(env):
    env.script["a.test"] = [httpx2.Response(500)]
    env.script["b.test"] = [completion({"x": 2})]
    await env.router.complete(req())
    body = env.calls[1][1]
    assert body["response_format"] == {"type": "json_object"}
    assert "schema" in body["messages"][0]["content"].lower()


async def test_429_cooldown_then_fallback_then_skip(env):
    env.script["a.test"] = [httpx2.Response(429, headers={"retry-after": "120"})]
    env.script["b.test"] = [completion({"x": 1}), completion({"x": 2}), completion({"x": 3})]
    r = await env.router.complete(req("nocache"))
    assert r.provider == "b" and env.hosts() == ["a.test", "b.test"]
    await env.router.complete(req("nocache"))  # a still cooling: skipped, no call
    assert env.hosts() == ["a.test", "b.test", "b.test"]
    env.clock.t += 121
    env.script["a.test"] = [completion({"x": 9})]
    r = await env.router.complete(req("nocache"))
    assert r.provider == "a"
    assert await env.router.state.status("a/m", None) == "ok"


async def test_breaker_open_half_open(env):
    env.script["a.test"] = [httpx2.Response(500), httpx2.Response(500)]
    env.script["b.test"] = [completion({"x": 1})] * 5
    await env.router.complete(req("nocache"))
    await env.router.complete(req("nocache"))  # 2 failures -> open
    assert await env.router.state.status("a/m", None) == "breaker"
    await env.router.complete(req("nocache"))
    assert env.hosts().count("a.test") == 2  # skipped while open
    env.clock.t += 31  # half-open: one probe allowed
    env.script["a.test"] = [httpx2.Response(500)]
    await env.router.complete(req("nocache"))
    assert env.hosts().count("a.test") == 3
    await env.router.complete(req("nocache"))  # probe failed -> open again, no new probe
    assert env.hosts().count("a.test") == 3
    env.clock.t += 31
    env.script["a.test"] = [completion({"x": 7})]
    assert (await env.router.complete(req("nocache"))).provider == "a"  # probe ok -> closed
    env.script["a.test"] = [completion({"x": 8})]
    assert (await env.router.complete(req("nocache"))).provider == "a"


async def test_cache_hit_zero_calls(env):
    env.script["a.test"] = [completion({"x": 1})]
    await env.router.complete(req())
    r = await env.router.complete(req())
    assert r.cached and r.data == {"x": 1} and len(env.calls) == 1
    # different schema version -> miss
    env.script["a.test"] = [completion({"x": 5})]
    other = LlmRequest(task="t", prompt="hi", schema=Schema.from_json(SCHEMA.json_schema, "2"))
    assert not (await env.router.complete(other)).cached


async def test_repair_retry_then_ok(env):
    env.script["a.test"] = [completion({"x": "bad"}), completion({"x": 3})]
    r = await env.router.complete(req())
    assert r.data == {"x": 3} and env.hosts() == ["a.test", "a.test"]
    repair = env.calls[1][1]["messages"]
    assert repair[-1]["role"] == "user" and "x" in repair[-1]["content"]
    assert [rec.outcome for rec in env.logger.pending] == ["invalid", "ok"]


async def test_repair_fails_falls_through(env):
    env.script["a.test"] = [completion("not json"), completion({"x": "still bad"})]
    env.script["b.test"] = [completion({"x": 4})]
    r = await env.router.complete(req())
    assert r.provider == "b" and env.hosts() == ["a.test", "a.test", "b.test"]
    assert env.logger.pending[-2].fallback_reason == "invalid_output"


async def test_all_fail(env):
    env.script["a.test"] = [httpx2.Response(500)]
    env.script["b.test"] = [httpx2.Response(401)]
    with pytest.raises(AllProvidersFailed):
        await env.router.complete(req())


async def test_rpm_and_daily_quota_skip(env):
    env.router.cfg.providers["a"].models["m"].rpm = 1
    env.router.cfg.providers["b"].models["m"].rpd = 1
    env.script["a.test"] = [completion({"x": 1})]
    env.script["b.test"] = [completion({"x": 1})]
    await env.router.complete(req("nocache"))  # a used (rpm 1)
    await env.router.complete(req("nocache"))  # a rate-limited -> b
    assert env.hosts() == ["a.test", "b.test"]
    with pytest.raises(AllProvidersFailed):
        await env.router.complete(req("nocache"))  # a rate, b daily quota
    assert await env.router.state.status("b/m", 1) == "quota"
    env.clock.t += 61  # rpm window rolls over
    env.script["a.test"] = [completion({"x": 1})]
    assert (await env.router.complete(req("nocache"))).provider == "a"


async def test_local_only_skips_remote(env):
    env.script["loc.test"] = [completion({"x": 1})]
    r = await env.router.complete(req("priv"))
    assert r.provider == "loc" and env.hosts() == ["loc.test"]
    with pytest.raises(
        AllProvidersFailed
    ):  # no local provider in this chain: never leaves the machine
        await env.router.complete(req("nocache", pii_policy="local_only"))
    assert env.hosts() == ["loc.test"]


async def test_call_log_has_no_prompt_and_flushes_in_batches(env):
    env.script["a.test"] = [completion({"x": 1}, 11, 7)]
    await env.router.complete(req())
    rec = env.logger.pending[0]
    assert (rec.provider, rec.model, rec.task, rec.tokens_in, rec.tokens_out, rec.outcome) == (
        "a",
        "m",
        "t",
        11,
        7,
        "ok",
    )
    assert "hi" not in repr(rec)
    await env.logger.flush()
    assert len(env.sink.batches) == 1 and env.logger.pending == []


async def test_pii_hook_applied(env):
    class Hook:
        def scrub(self, messages, policy):
            return [{**m, "content": m["content"].replace("hi", "<P1>")} for m in messages], "ctx"

        def restore(self, data, ctx):
            assert ctx == "ctx"
            return {"x": data["x"] + 100}

    env.router.pii = Hook()
    env.script["a.test"] = [completion({"x": 1})]
    r = await env.router.complete(req())
    assert "<P1>" in str(env.calls[0][1]["messages"]) and r.data == {"x": 101}
