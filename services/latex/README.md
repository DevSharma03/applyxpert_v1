# services/latex (T-017)

Tectonic 0.17.0 (MIT) behind a tiny FastAPI app. `POST /v1/compile {tex, files?}` -> `application/pdf`; `GET /healthz`. Auth: `X-Service-Token` or `Authorization: Bearer` = `LATEX_SERVICE_TOKEN`.

Sandbox layers: pre-compile denylist (`app/scan.py`) -> `tectonic -X compile --untrusted --only-cached` (cache baked at build by `tools/warm.py`) -> `prlimit` (CPU, output size, procs) + 10 s wall kill of the process group -> per-request dir on tmpfs `/work` -> container: `core` network only, read-only rootfs, non-root, `cap_drop: ALL`, 512 MB.

Bundle cache must cover every allowlisted package and font size; if you add a package to `ALLOWED_PACKAGES`, it is warmed automatically. A new font size/shape fails offline: extend `tools/warm.py`.

Templates (`templates/{classic,compact,modern}/main.tex`): single column, no tables/images. Jinja2 syntax using filters `tex` (escape), `select`, `map`, `join`. Sample data: `tests/sample_resume.json`.

Tests: `pytest -q` (scan + API; needs jinja2 from requirements-dev) and `node scripts/check-latex.mjs` (container: offline compile, blocked samples, limits, no network).
