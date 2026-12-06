#!/usr/bin/env node
// node scripts/scaffold/add-ats-adapter.mjs <kebab-name> [--dry-run]
import { emit, parse, pascal, snake } from './lib.mjs';

const { name, dry } = parse(process.argv.slice(2), 'add-ats-adapter');
const P = pascal(name), s = snake(name), c = 'services/crawler';

const files = {
  [`${c}/adapters/${s}.py`]: `"""ATS adapter: ${name}. Pure parsing, no network and no DB (R1, R6)."""

from __future__ import annotations

from abc import ABC, abstractmethod

from pydantic import BaseModel


class NormalizedJob(BaseModel):
    """TODO scaffold: replace with the normalized job schema (docs/04-database.md)."""

    source: str
    external_id: str
    title: str
    company: str
    location: str | None = None
    description_text: str
    apply_url: str


# TODO scaffold: delete this ABC and import the adapter base from the crawler once T-031 lands.
class AtsAdapter(ABC):
    name: str

    @abstractmethod
    def parse(self, payload: dict[str, object]) -> list[NormalizedJob]:
        """Turn one raw ATS response into normalized jobs."""


class ${P}Adapter(AtsAdapter):
    name = "${name}"

    def parse(self, payload: dict[str, object]) -> list[NormalizedJob]:
        raw = payload.get("jobs", [])
        jobs = raw if isinstance(raw, list) else []
        return [
            NormalizedJob(
                source=self.name,
                external_id=str(j["id"]),
                title=str(j["title"]),
                company=str(j["company"]),
                location=j.get("location"),
                description_text=str(j.get("description", "")),
                apply_url=str(j["url"]),
            )
            for j in jobs
        ]
`,
  [`${c}/adapters/__init__.py`]: '',
  [`${c}/tests/test_${s}.py`]: `"""Run from services/crawler: python -m pytest tests/test_${s}.py"""

from pathlib import Path

from adapters.${s} import ${P}Adapter

FIXTURES = Path(__file__).parent / "fixtures" / "${s}"

# TODO scaffold: make pass. Set PENDING = False once a recorded fixture is asserted below.
PENDING = True


def test_parse_matches_recorded_fixture() -> None:
    sample = {"jobs": [{"id": 1, "title": "T", "company": "C", "url": "https://x.example/1"}]}
    jobs = ${P}Adapter().parse(sample)
    assert [j.external_id for j in jobs] == ["1"]
    # TODO scaffold: also compare to FIXTURES / "sample.json" -> "expected.json".
    assert FIXTURES.name == "${s}"
    assert not PENDING, "TODO scaffold: make pass (set PENDING = False)"
`,
  [`${c}/tests/fixtures/${s}/README.md`]: `# ${name} fixtures

Put recorded, scrubbed ATS responses here (\`sample.json\`) with the expected normalized output
(\`expected.json\`). Never commit live personal data. Re-record manually; CI never hits the network.
`,
};
// __init__.py is optional: skip if it already exists instead of refusing.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT } from './lib.mjs';
if (existsSync(resolve(ROOT, `${c}/adapters/__init__.py`))) delete files[`${c}/adapters/__init__.py`];
emit(files, dry);
if (!dry) console.log(`\nnext: set PENDING=False in tests/test_${s}.py, then ruff check + python -m pytest in ${c}`);
