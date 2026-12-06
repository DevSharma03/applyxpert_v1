import io
import json
import logging

import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.core.logging import JsonFormatter
from app.main import create_app

TOKEN = "t" * 32


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_TOKEN", TOKEN)
    get_settings.cache_clear()
    return TestClient(create_app(), raise_server_exceptions=False)


def test_healthz_open(client):
    assert client.get("/healthz").status_code == 200


@pytest.mark.parametrize(
    "headers", [{}, {"X-Service-Token": "wrong"}, {"Authorization": "Bearer x"}]
)
def test_v1_rejects(client, headers):
    r = client.get("/v1/ping", headers=headers)
    assert r.status_code == 401
    assert r.headers["content-type"].startswith("application/problem+json")
    body = r.json()
    assert body["status"] == 401 and body["code"] == "unauthorized"


@pytest.mark.parametrize(
    "headers", [{"X-Service-Token": TOKEN}, {"Authorization": f"Bearer {TOKEN}"}]
)
def test_v1_accepts(client, headers):
    r = client.get("/v1/ping", headers=headers)
    assert r.status_code == 200 and r.json() == {"pong": True}


def test_unknown_route_problem_json(client):
    r = client.get("/nope")
    assert r.status_code == 404
    assert r.headers["content-type"].startswith("application/problem+json")


def test_settings_fail_without_token(monkeypatch):
    monkeypatch.delenv("AI_SERVICE_TOKEN", raising=False)
    monkeypatch.setenv("AI_SERVICE_TOKEN", "")
    get_settings.cache_clear()
    with pytest.raises(ValueError):
        get_settings()


def test_secret_not_in_repr(client):
    assert TOKEN not in repr(get_settings())


def test_log_has_request_id_and_redacts(client):
    buf = io.StringIO()
    h = logging.StreamHandler(buf)
    h.setFormatter(JsonFormatter())
    logging.getLogger("app.access").addHandler(h)
    r = client.get("/v1/ping", headers={"X-Service-Token": TOKEN, "X-Request-Id": "rid-1"})
    assert r.headers["x-request-id"] == "rid-1"
    assert TOKEN not in buf.getvalue()
    assert json.loads(buf.getvalue().splitlines()[0])["request_id"] == "rid-1"
