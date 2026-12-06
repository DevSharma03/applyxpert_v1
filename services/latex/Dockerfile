# T-017. Build has network (fetch Tectonic + warm its bundle cache); runtime needs none (core network is internal, run with --only-cached).
# TODO(digest): pin base by sha256 once a registry policy is chosen (CI trivy gates it meanwhile).
FROM python:3.12-slim-bookworm
ARG TECTONIC_VERSION=0.17.0
ARG TECTONIC_SHA256_AMD64=8533d07f9ccbd7a65824b9e0459041bca34af1eb33daba48f59215593753a3b7
ARG TECTONIC_SHA256_ARM64=b10954a95404f3ab2328d2fa59a5ebab8e657f893fab096f98be8db7c0c979b8
ARG TARGETARCH
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PORT=8200 TECTONIC_CACHE_DIR=/opt/tectonic-cache LATEX_WORKDIR=/work
WORKDIR /srv
RUN python - <<'PY'
import hashlib, os, tarfile, urllib.request
a = {"amd64": ("x86_64", os.environ["TECTONIC_SHA256_AMD64"]), "arm64": ("aarch64", os.environ["TECTONIC_SHA256_ARM64"])}[os.environ.get("TARGETARCH", "amd64")]
v = os.environ["TECTONIC_VERSION"]
data = urllib.request.urlopen(f"https://github.com/tectonic-typesetting/tectonic/releases/download/tectonic%40{v}/tectonic-{v}-{a[0]}-unknown-linux-musl.tar.gz").read()
assert hashlib.sha256(data).hexdigest() == a[1], "tectonic checksum mismatch"
open("/tmp/t.tgz", "wb").write(data)
tarfile.open("/tmp/t.tgz").extract("tectonic", "/usr/local/bin", filter="data")
os.remove("/tmp/t.tgz")
PY
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app
COPY tools ./tools
RUN mkdir -p /opt/tectonic-cache /work && python tools/warm.py && chmod -R a+rX /opt/tectonic-cache && chmod 1777 /work
COPY templates ./templates
RUN useradd -u 1000 -r latex
USER 1000
EXPOSE 8200
HEALTHCHECK --interval=5s --timeout=3s --retries=10 --start-period=3s \
  CMD ["python", "-c", "import os,urllib.request as u; u.urlopen(f'http://127.0.0.1:{os.environ[\"PORT\"]}/healthz', timeout=2)"]
CMD ["sh", "-c", "exec uvicorn --factory app.main:create_app --host 0.0.0.0 --port ${PORT} --no-access-log"]
