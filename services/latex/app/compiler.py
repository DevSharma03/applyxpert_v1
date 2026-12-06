import logging
import os
import re
import shutil
import signal
import subprocess
import tempfile
from pathlib import Path

WORKDIR = Path(os.environ.get("LATEX_WORKDIR", "/work"))
TIMEOUT_S = float(os.environ.get("LATEX_TIMEOUT_S", "10"))
MAX_PDF = 5 * 1024 * 1024
FILE_NAME = re.compile(r"^[A-Za-z0-9_-]+\.tex$")


class CompileError(Exception):
    def __init__(self, status: int, detail: str):
        super().__init__(detail)
        self.status, self.detail = status, detail


def compile_pdf(tex: str, files: dict[str, str]) -> bytes:
    for name in files:  # validate before touching the filesystem (no workdir needed to reject)
        if not FILE_NAME.match(name) or name == "main.tex":
            raise CompileError(422, f"bad file name {name!r}")
    WORKDIR.mkdir(parents=True, exist_ok=True)
    work = Path(tempfile.mkdtemp(dir=WORKDIR))  # per-request dir on tmpfs
    try:
        for name, body in files.items():
            if not FILE_NAME.match(name) or name == "main.tex":
                raise CompileError(422, f"bad file name {name!r}")
            (work / name).write_text(body, encoding="utf-8")
        (work / "main.tex").write_text(tex, encoding="utf-8")
        env = {
            "PATH": "/usr/local/bin:/usr/bin",
            "TECTONIC_CACHE_DIR": os.environ.get("TECTONIC_CACHE_DIR", "/opt/tectonic-cache"),
            "HOME": str(work),
            "SOURCE_DATE_EPOCH": "0",
        }
        proc = subprocess.Popen(
            [
                "prlimit",
                f"--cpu={int(TIMEOUT_S) + 1}",
                f"--fsize={MAX_PDF + 1}",
                "--nproc=64",  # runaway output -> SIGXFSZ
                "tectonic",
                "-X",
                "compile",
                "--untrusted",
                "--only-cached",
                "--outdir",
                str(work),
                str(work / "main.tex"),
            ],
            cwd=work,
            env=env,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            start_new_session=True,  # own process group so the whole tree can be killed
        )
        try:
            out, _ = proc.communicate(timeout=TIMEOUT_S)
        except subprocess.TimeoutExpired:
            os.killpg(proc.pid, signal.SIGKILL)
            proc.communicate()
            raise CompileError(408, "compile timed out") from None
        finally:
            try:
                os.killpg(proc.pid, signal.SIGKILL)  # reap stragglers
            except ProcessLookupError:
                pass
        pdf = work / "main.pdf"
        if proc.returncode != 0 or not pdf.exists():
            log = out.decode("utf-8", "replace")[-1500:]
            logging.getLogger("latex").warning("compile failed rc=%s: %s", proc.returncode, log)  # raw tail stays in logs only
            raise CompileError(422, "compile failed: " + log.replace(str(work), "").replace("/work/", "").replace("//", "/"))
        if pdf.stat().st_size > MAX_PDF:
            raise CompileError(413, "output too large")
        return pdf.read_bytes()
    finally:
        shutil.rmtree(work, ignore_errors=True)
