---
name: add-ats-adapter
description: Scaffold a crawler ATS adapter (services/crawler/adapters/<name>.py, test, fixture dir) with a Pydantic v2 normalized-job schema and a failing-first test. Use when adding support for a new ATS (Greenhouse-style API, Lever, etc.).
---

# add-ats-adapter

Use for each new ATS source. Respect R5/R6: no automation of LinkedIn/Indeed/Glassdoor; ask before hitting a new external domain (CLAUDE.md §9).

1. `node scripts/scaffold/add-ats-adapter.mjs <kebab-name> [--dry-run]` (refuses to overwrite).
2. Generated: `services/crawler/adapters/<snake>.py`, `tests/test_<snake>.py`, `tests/fixtures/<snake>/README.md`.
3. Record a scrubbed fixture in the fixture dir; never test against the live network.
4. Fill `parse()` and align `NormalizedJob` with `docs/04-database.md`.
5. Once T-031 exists, delete the template `AtsAdapter` ABC and import the real base (`# TODO scaffold`).
6. Set `PENDING = False` in the test (`# TODO scaffold: make pass`) after asserting against the fixture.
7. From `services/crawler`: `python -m pytest`; ruff clean.
