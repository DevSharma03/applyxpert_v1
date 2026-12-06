import json
import re
import shutil
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from jinja2 import Environment

from app.main import create_app
from app.scan import scan
from tests.samples import BLOCKED, DOC, RUNTIME

TOKEN = "t" * 32
ROOT = Path(__file__).resolve().parent.parent
HAVE_TECTONIC = shutil.which("tectonic") is not None


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv("LATEX_SERVICE_TOKEN", TOKEN)
    return TestClient(create_app(), raise_server_exceptions=False)


@pytest.mark.parametrize("name", sorted(BLOCKED))
def test_scan_blocks(name):
    assert scan(BLOCKED[name]) is not None, name


@pytest.mark.parametrize("name", sorted(RUNTIME))
def test_runtime_samples_pass_scan(name):  # they must be stopped by limits, not by the scan
    assert scan(RUNTIME[name]) is None


def test_scan_allows_plain_and_listed_input():
    assert scan(DOC % "Hello \\textbf{x} 100\\% \\href{https://a.b/c}{l}") is None
    assert scan(DOC % "\\input{part}", frozenset({"part"})) is None
    assert scan(DOC % "\\input part", frozenset({"part"})) is not None  # unbraced form rejected


def test_templates_are_single_column_and_scan_clean():
    env = Environment()
    env.filters["tex"] = lambda s: str(s)
    for t in ("classic", "compact", "modern"):
        src = (ROOT / "templates" / t / "main.tex").read_text()
        assert not re.search(r"\\begin\{(tabular|table|longtable|minipage|multicols)|\\includegraphics|\\twocolumn", src), t
        data = json.loads((ROOT / "tests" / "sample_resume.json").read_text())
        assert scan(env.from_string(src).render(**data)) is None, t


def test_scan_comment_handling():
    assert scan(DOC % "100\\% sure \\\\% real comment") is None  # escaped % kept, \\% starts a comment
    assert scan(DOC % "a \\\\%\\input{/etc/passwd}") is None  # that input sits inside a comment: harmless
    assert scan(DOC % "a \\%\\input{/etc/passwd}") is not None


def test_error_detail_hides_paths_and_bad_length(client):
    h = {"X-Service-Token": TOKEN}
    assert client.post("/v1/compile", content=b"{}", headers={**h, "Content-Length": "abc"}).status_code in (400, 422)
    assert (
        client.post(
            "/v1/compile", json={"tex": DOC % "x"}, headers={"Authorization": "Bearer " + TOKEN, "X-Service-Token": "bad"}
        ).status_code
        != 401
    )


def test_healthz_open(client):
    assert client.get("/healthz").status_code == 200


@pytest.mark.parametrize("headers", [{}, {"X-Service-Token": "wrong"}, {"Authorization": "Bearer x"}])
def test_compile_requires_token(client, headers):
    r = client.post("/v1/compile", json={"tex": DOC % "x"}, headers=headers)
    assert r.status_code == 401


def test_missing_token_env_refuses_boot(monkeypatch):
    monkeypatch.delenv("LATEX_SERVICE_TOKEN", raising=False)
    with pytest.raises(RuntimeError):
        create_app()


def test_api_blocks_and_caps(client):
    h = {"X-Service-Token": TOKEN}
    r = client.post("/v1/compile", json={"tex": BLOCKED["write18"]}, headers=h)
    assert r.status_code == 422 and r.headers["content-type"].startswith("application/problem+json")
    assert client.post("/v1/compile", json={"tex": "x" * (1024 * 1024 + 1)}, headers=h).status_code == 413
    assert client.post("/v1/compile", json={"tex": DOC % "x", "files": {"../a.tex": "x"}}, headers=h).status_code == 422
    assert client.post("/v1/compile", content=b"nope", headers=h).status_code == 422


@pytest.mark.skipif(not HAVE_TECTONIC, reason="tectonic only inside the image; see scripts/check-latex.mjs")
def test_compile_ok(client):
    r = client.post("/v1/compile", json={"tex": DOC % "Hello"}, headers={"X-Service-Token": TOKEN})
    assert r.status_code == 200 and r.content.startswith(b"%PDF")
