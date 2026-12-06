# 07 ML, NLP and automation logic

Principle (R2): deterministic → local ML → LLM. The LLM is the escalation tier, called in batches. **Target:** after 4 weeks of use, under 15% of emails and under 20% of apply questions reach an LLM.

## Router {#router}
See 02-architecture §LLM router. Test with mock providers: 429 → cooldown → fallback; breaker open/half-open; schema repair; cache hit makes zero calls; scrubber round-trip.

## Resume {#resume}
**Parse** (`/v1/resume/parse`): PDF → PyMuPDF blocks with coordinates; DOCX → python-docx. Reading-order fix for columns, section detection by heading dictionary plus layout, dates by regex + `dateparser`, contact info by regex, skills by taxonomy match (ESCO/O*NET subset + user additions). Sections below 0.7 confidence go to **one** batched LLM call. Output: JSON Resume + `parse_report` (per-field confidence).

**ATS parse check (ParseHealth, 0–100):**
| Check | Points |
|---|---|
| Text layer present, extractable text ratio ≥ 0.9 | 25 |
| Single reading order (no multi-column interleave; block x-clusters) | 20 |
| Standard section headings recognized (Experience, Education, Skills…) | 15 |
| Contact info found as text (not image/header only) | 10 |
| Dates parse consistently | 10 |
| Fonts embedded and Unicode-mapped; no tables or text boxes holding content | 10 |
| Length 1–2 pages; no content in header/footer | 10 |
Each failed check returns a fix suggestion. This is a parser-compatibility test, not a claim about any one vendor's scoring.

**JD match score (0–100):** `0.6·required_skill_coverage + 0.2·preferred_skill_coverage + 0.1·title_similarity + 0.1·semantic_similarity`. Missing skills are listed with where they could honestly appear. Show both numbers separately (ParseHealth, JDMatch).

**Tailor** (`/v1/resume/tailor`): input master JSON + JD analysis; output = selection, ordering and rephrasing operations (JSON patch). **Truth guard:** reject any patch introducing entities (employer, school, degree, date, skill, metric) not present in the master; the user accepts changes one by one. One LLM call per tailoring (cached by job).

## Jobs {#jobs}
**Extraction cascade:** (1) ATS API adapters: Greenhouse, Lever, Ashby, Workable, SmartRecruiters → (2) JSON-LD `JobPosting` and microdata → (3) sitemaps and RSS/Atom → (4) free aggregators (Adzuna IN, Remotive, RemoteOK, Himalayas, Arbeitnow, HN) → (5) agentic fallback once per site (T-043, stretch) that emits a cached wrapper; wrapper-induction training stays Later.

**Discovery:** seeded board-token lists; Common Crawl index queries for ATS URL patterns; ATS fingerprinting from career-page links; user-submitted URLs via import.

**Normalizer:** work mode (remote/hybrid/onsite) by rules on location text and keywords; country/region mapping; salary parsing with currency and period; seniority from title + years; dedupe by canonical URL then `content_hash` and fuzzy title+company+location.

**Eligibility rules (regex + gazetteer, LLM only for ambiguous shortlist items):** `work_auth_required(country)`, `visa_sponsorship(yes/no/unknown)`, `location_restricted(countries/timezones)`, `min_experience_years`, `language_required`, `security_clearance`, `onsite_days`. Output flags with the matching sentence as evidence.

**Match score:** hard filters first (country/work mode/eligibility vs the user's preferences, not closed). Then
`score = 0.45·semantic + 0.25·skill_overlap + 0.10·title_sim + 0.10·seniority_fit + 0.10·preference_fit`.
Explanations show the top 3 factors. [Later] LightGBM ranker trained on `job_feedback`.

**Freshness:** tiered re-crawl (hot companies 6 h, others 24–72 h); closed when 404 or missing for 3 runs.

## Mail {#mail}
**Labels:** `applied_confirmation, assessment, interview_invite, rejection, offer, recruiter_outreach, job_alert, other`.
**Entities:** company, role, dates/times, meeting links (Meet/Zoom/Teams), recruiter name.

**Cascade per email:**
1. Preprocess: headers, sender domain, ATS fingerprint, strip quoted text and HTML, drop hidden text, `.ics` detection.
2. Rules (precision ≥ 0.95 patterns). Accept when exactly one rule family fires.
3. ML: zero-shot NLI at cold start → TF-IDF + logistic regression once ≥ 200 labels → [Later] DistilBERT. Accept if p ≥ 0.85 **and** agrees with rules (or rules silent).
4. Disagreement or low confidence → queue; each sync batches up to 15 emails per LLM call. The LLM returns `{label, entities, evidence_quote, which_tier_was_wrong}`.
5. **Grounding check (deterministic):** `evidence_quote` must appear in the cleaned text; dates must parse; company must match sender, subject or body. If it fails → label `other`, flag for the user. No LLM→LLM chaining.
6. Persist to `mail_label_log` with weights: user correction 1.0 · LLM+grounded 0.6 · confident ML 0.4.
7. Link to an application by fuzzy company+role+date; propose a status change; the state machine decides (03-backend).
8. `job_alert` emails: extract job links (URL parsing + ATS patterns) and hand them to import-by-URL (T-049). Apply the SSRF guard; ignore links outside known ATS/JSON-LD paths.

**Retrain:** weekly or after ≥ 200 new weighted labels; promote only if macro-F1 on the user-corrected holdout improves. **Metrics tracked:** macro-F1, LLM-share %, grounding-fail %, user-correction rate.

## Apply {#apply}
**Scout:** extract fields (label, name, type, options, required, section, conditional hints), page-by-page.
**Deterministic mapper:** label normalization → profile key via dictionary and embedding match (cosine ≥ 0.82), option matching by normalized text and synonyms (e.g. "Yes, I am authorized" ↔ true).
**Answer bank:** embedding lookup for repeated questions (cosine ≥ 0.88 auto-fill with a "from bank" chip; 0.75–0.88 suggest).
**Batch generation:** all remaining free-text questions for the run (or Workday step) go in **one** `answer-batch` call with job context + master profile facts; answers use only profile facts (same truth guard); sensitive fields are skipped and marked "Needs you".
**Fill and verify:** type with human-like delays; read back values; parse validation messages; deterministic retry up to 2; then `blocked`.
**Caps:** default 15 applications/day, 5/day per ATS domain, 20–60 s jitter between submits; configurable.

## Evaluation harness (`services/ai/eval`)
Fixtures in `services/ai/tests/fixtures/` (synthetic and anonymized). Metrics per component: parser field accuracy; ParseHealth rule tests; mail macro-F1 and LLM-share; mapper precision/recall; match nDCG@10 on hand-labelled pairs. `pytest -m eval` prints a table that goes into the README.

## Later (not v1)
Fine-tuned bi-encoder (contrastive) · LightGBM ranker · DistilBERT mail classifier · 4B QLoRA model (Qwen3-4B/Gemma 3 4B/Phi-4-mini; GGUF Q4_K_M on Ollama) for bullet rewriting, JD→JSON, mail extraction. Training data accrues from `mail_label_log`, `job_feedback`, `llm_calls` (use open-weight teachers to respect provider terms).
