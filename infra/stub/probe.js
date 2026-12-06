// Healthcheck helper: exit 0 if http://127.0.0.1:$PORT/healthz answers 200.
fetch(`http://127.0.0.1:${process.env.PORT || 8000}/healthz`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1));
