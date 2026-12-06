import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import create_app
from tests.llm.conftest import Env, completion

H = {"X-Service-Token": "t" * 32}
BODY = {"task": "t", "prompt": "hi", "schema": {"type": "object", "required": ["x"]}}


@pytest.fixture
def setup(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "t" * 32)
    get_settings.cache_clear()
    app = create_app()
    env = Env()
    app.state.llm_router = env.router
    return TestClient(app, raise_server_exceptions=False), env


def test_requires_auth(setup):
    assert setup[0].post("/v1/llm/complete", json=BODY).status_code == 401


def test_complete_ok(setup):
    c, env = setup
    env.script["a.test"] = [completion({"x": 1})]
    r = c.post("/v1/llm/complete", json=BODY, headers=H)
    assert r.status_code == 200 and r.json()["data"] == {"x": 1} and r.json()["provider"] == "a"


def test_unknown_task_422_and_exhausted_503(setup):
    c, env = setup
    assert c.post("/v1/llm/complete", json={**BODY, "task": "zzz"}, headers=H).status_code == 422
    env.script["a.test"] = [completion({"nope": 1})] * 2
    env.script["b.test"] = [completion({"nope": 1})] * 2
    r = c.post("/v1/llm/complete", json=BODY, headers=H)
    assert r.status_code == 503 and r.headers["content-type"].startswith("application/problem+json")


def test_messages_or_prompt_required(setup):
    c, _ = setup
    b = {k: v for k, v in BODY.items() if k != "prompt"}
    assert c.post("/v1/llm/complete", json=b, headers=H).status_code == 422
