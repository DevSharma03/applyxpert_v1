import json
import logging
import re
from contextvars import ContextVar

request_id_var: ContextVar[str] = ContextVar("request_id", default="-")
_SECRET = re.compile(r"(?i)((?:authorization|x-service-token|token|secret|password)\W{0,4})\S+")


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        msg = _SECRET.sub(r"\1[REDACTED]", record.getMessage())
        out = {
            "ts": self.formatTime(record, "%Y-%m-%dT%H:%M:%S"),
            "level": record.levelname.lower(),
            "logger": record.name,
            "msg": msg,
            "request_id": request_id_var.get(),
            **getattr(record, "extra_fields", {}),
        }
        if record.exc_info:
            out["exc"] = _SECRET.sub(r"\1[REDACTED]", self.formatException(record.exc_info))
        return json.dumps(out)


def setup_logging(level: str = "INFO") -> None:
    h = logging.StreamHandler()
    h.setFormatter(JsonFormatter())
    root = logging.getLogger()
    root.handlers[:] = [h]
    root.setLevel(level.upper())
