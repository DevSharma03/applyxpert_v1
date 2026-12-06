#!/usr/bin/env node
// node scripts/scaffold/add-mail-rule.mjs <kebab-name> [--dry-run]
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT, emit, parse, pascal, snake } from './lib.mjs';

const { name, dry } = parse(process.argv.slice(2), 'add-mail-rule');
const P = pascal(name), s = snake(name), r = 'services/ai/app/mail/rules';

const files = {
  [`${r}/${s}.py`]: `"""Deterministic mail rule: ${name}. Runs before ML/LLM (R2). Mail is hostile (R6)."""

from __future__ import annotations

from pydantic import BaseModel


class MailInput(BaseModel):
    subject: str
    body_text: str
    sender: str = ""


class RuleHit(BaseModel):
    rule: str
    label: str
    evidence: str  # exact quote from the mail; must exist in the source (R3)


class ${P}Rule:
    name = "${name}"

    def match(self, mail: MailInput) -> RuleHit | None:
        # TODO scaffold: real patterns and label. Return None when unsure so the cascade continues.
        needle = "TODO-scaffold-pattern"
        if needle in mail.subject:
            return RuleHit(rule=self.name, label="other", evidence=needle)
        return None
`,
  [`${r}/__init__.py`]: '',
  [`services/ai/tests/test_mail_rule_${s}.py`]: `from app.mail.rules import ${s}

# TODO scaffold: make pass. Set PENDING = False once match() has real patterns and fixtures below.
PENDING = True


def test_hit_has_quoted_evidence() -> None:
    mail = ${s}.MailInput(subject="re: TODO-scaffold-pattern", body_text="")
    hit = ${s}.${P}Rule().match(mail)
    assert hit is not None
    assert hit.evidence in mail.subject


def test_no_hit_on_unrelated_mail() -> None:
    other = ${s}.MailInput(subject="hello", body_text="lunch?")
    assert ${s}.${P}Rule().match(other) is None
    assert not PENDING, "TODO scaffold: make pass (set PENDING = False)"
`,
};
if (existsSync(resolve(ROOT, `${r}/__init__.py`))) delete files[`${r}/__init__.py`];
emit(files, dry);
if (!dry) console.log(`\nnext: set PENDING=False in tests/test_mail_rule_${s}.py, then ruff check + pytest in services/ai`);
