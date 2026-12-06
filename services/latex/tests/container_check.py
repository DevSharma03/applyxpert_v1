"""Runs INSIDE the hardened container (stdlib only): `docker exec -i <c> python /t/container_check.py < {"templates": {name: tex}}`.
The container has --network none, so this proves compile works offline and that outbound traffic fails."""

import json
import os
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request

sys.path.insert(0, os.path.dirname(__file__))
from samples import BLOCKED, DOC, RUNTIME  # noqa: E402

URL = "http://127.0.0.1:%s" % os.environ.get("PORT", "8200")
TOKEN = os.environ["LATEX_SERVICE_TOKEN"]
fails: list[str] = []


def post(tex, files=None, token=TOKEN, timeout=30):
    body = json.dumps({"tex": tex, "files": files or {}}).encode()
    req = urllib.request.Request(URL + "/v1/compile", body, {"Content-Type": "application/json", "X-Service-Token": token})
    t = time.monotonic()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read(), time.monotonic() - t
    except urllib.error.HTTPError as e:
        return e.code, e.read(), time.monotonic() - t


def check(ok, msg):
    print(("ok   " if ok else "FAIL ") + msg)
    if not ok:
        fails.append(msg)


# 1. no network at runtime
for host in ("1.1.1.1", "8.8.8.8"):
    try:
        socket.create_connection((host, 443), timeout=3).close()
        check(False, f"outbound to {host} must fail")
    except OSError:
        check(True, f"outbound to {host}:443 fails")
try:
    socket.getaddrinfo("example.com", 443)
    check(False, "DNS must fail")
except OSError:
    check(True, "DNS resolution fails")

# 2. compile works offline, under 10 s
st, pdf, dt = post(DOC % "Hello offline")
check(st == 200 and pdf.startswith(b"%PDF") and dt < 10, f"plain compile 200 in {dt:.2f}s")
for name, tex in json.load(sys.stdin).get("templates", {}).items():
    st, pdf, dt = post(tex)
    check(st == 200 and pdf.startswith(b"%PDF") and dt < 10, f"template {name} compiles offline in {dt:.2f}s ({len(pdf)} bytes)")
    if st != 200:
        print(pdf[:1500].decode("utf-8", "replace"))

st, body, _ = post(DOC % "\\undefinedcmd")
check(st == 422 and b"/work" not in body, "compile error detail hides server paths")

# 3. auth
check(post(DOC % "x", token="wrong")[0] == 401, "bad token -> 401")

# 4. blocked samples (scan)
for name, tex in BLOCKED.items():
    st, body, _ = post(tex)
    check(st == 422 and b"sandbox policy" in body, f"blocked: {name}")

# 5. runtime limits: pass the scan, must be killed / fail fast, never 200 and never hang
for name, tex in RUNTIME.items():
    st, body, dt = post(tex, timeout=40)
    check(st != 200 and dt < 14, f"runtime sample {name}: status {st} after {dt:.1f}s")

# 6. defence in depth: bypass the scan and hit Tectonic --untrusted directly
os.makedirs("/work/direct", exist_ok=True)
cmd = ["tectonic", "-X", "compile", "--untrusted", "--only-cached", "--outdir", "/work/direct"]
cases = {
    "write18": DOC % "\\immediate\\write18{touch /work/direct/pwned}",
    "input_passwd": DOC % "\\input{/etc/passwd}",
}
for name, tex in cases.items():
    open(f"/work/direct/{name}.tex", "w").write(tex)
    r = subprocess.run(cmd + [f"/work/direct/{name}.tex"], capture_output=True, text=True, timeout=20, cwd="/work/direct")
    pdf_path = f"/work/direct/{name}.pdf"
    leaked = os.path.exists(pdf_path) and b"root:" in open(pdf_path, "rb").read()
    check(not os.path.exists("/work/direct/pwned") and not leaked, f"tectonic --untrusted neutralises {name} (rc={r.returncode})")

# 7. rootfs read-only, non-root
check(os.getuid() == 1000, "runs as uid 1000")
try:
    open("/srv/x", "w")
    check(False, "rootfs must be read-only")
except OSError:
    check(True, "rootfs read-only")

print("RESULT", "FAIL" if fails else "PASS")
sys.exit(1 if fails else 0)
