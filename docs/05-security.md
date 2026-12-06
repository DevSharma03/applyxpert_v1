# 05 Security

Holds resumes, mailbox access and job-site sessions for several people. Treat it as a small production system.

## Threat model (top risks)
| # | Threat | Impact | Primary controls |
|---|---|---|---|
| 1 | Prompt injection via emails, JDs, web pages | Wrong status, leaked data, wrong form answers | Untrusted-data handling (§LLM), schema outputs, no LLM-driven actions, grounding check |
| 2 | Stolen mail credentials | Mailbox read access | AES-256-GCM at rest, master key in env/secret file, never logged, per-connection revoke |
| 3 | SSRF via crawler, import-by-URL, resume links | Internal network access | URL guard (§Crawler) |
| 4 | Malicious upload (PDF/DOCX/LaTeX) | RCE, DoS, file read | Validation, parser sandbox, LaTeX sandbox |
| 5 | Cross-user data access | Privacy breach | `user_id` scoping, repo-layer guard, denial tests, optional Postgres RLS later |
| 6 | Account takeover | Everything | argon2id, rotating refresh, reuse detection, throttling, invite-only |
| 7 | Auto-apply misfire (wrong answers, spam) | Reputation | Approve-before-submit, sensitive-field rule, caps, kill switch |
| 8 | Secret leakage (git, logs, images) | Account loss | gitleaks, log redaction, no secrets in images |
| 9 | Supply chain | Compromise | Lockfiles, pinned digests, audit and trivy in CI |
| 10 | Third-party LLM data exposure | PII to providers | PII scrubber, `local_only` tasks, minimal context, user notice |

## Controls by area

### Identity and sessions
argon2id (tuned ≥ 64 MB, t=3) · invite-only registration · access JWT 15 min + refresh rotation with family revocation on reuse · httpOnly, Secure, SameSite=Lax cookies · CSRF double-submit on mutations · login throttling and generic error messages · `audit_log` for auth events.

### API
`helmet` · strict CORS (same-origin via proxy; allowlist if needed) · global validation pipe (whitelist, forbidNonWhitelisted) · body size limits · rate limits (see 03-backend) · RFC 7807 errors without stack traces · request IDs · no user-controlled file paths.

### Secrets and encryption
Secrets only via env/Docker secrets; `.env` is gitignored; `infra/.env.example` has placeholders only · `gitleaks` pre-commit and CI · AES-256-GCM with a random nonce for mail secrets and cleaned mail text; key from `APP_MASTER_KEY` (32 bytes) with a key-id prefix to allow rotation · never log request bodies for `/mail/*`, `/auth/*`, `/profile/*` · Postgres volume on an encrypted disk where the host supports it.

### Uploads and parsing
Max 5 MB; allow PDF, DOCX only; verify magic bytes, not extensions · reject encrypted/password PDFs and zip-bomb ratios · parse inside the `ai` container (no network needed for parsing; egress is for the router only, so keep parsing code path free of network calls) · timeouts and memory caps · store under random names outside any web root · antivirus optional (ClamAV container, later).

### LaTeX sandbox
Tectonic in the `latex` container: no network (`core` only, internal network), non-root, read-only root fs, `tmpfs` workdir, CPU/mem/time limits (10 s, 512 MB), run in untrusted mode where supported. Block `\write18`, `\input`/`\include` of absolute paths, `\openin`, `\immediate\write`, `\catcode` tricks, shell escape. Custom templates are validated by a denylist plus a test compile before use. User text is escaped by the renderer (G-07); users never supply raw LaTeX for the *content*, only for *templates*.

### Crawler {#crawler}
Honour `robots.txt` · identifiable UA · per-domain rate limits · **SSRF guard** on every request: resolve DNS, reject private, loopback and link-local ranges (incl. IPv6), re-check after redirects (max 3), only http(s), block `file:`/`gopher:`; pin the resolved IP for the request to defeat DNS rebinding · response size cap (5 MB) and content-type allowlist · never execute page scripts except in the fallback renderer, which runs with no cookies and a separate browser context · allowlist of crawl source kinds; new domains need approval (CLAUDE.md §9).

### Apply worker {#apply}
Browser profile per user in an isolated volume · only whitelisted ATS domains are auto-filled; others open in assisted mode · LLM output may only fill field *values*; it never selects the URL, clicks or submits · sensitive fields only from user-stored answers (R5) · screenshots stored with 30-day retention · daily caps per user and per ATS, jittered delays, backoff on errors · kill switch · noVNC bound to localhost or behind auth, never public · no automation on LinkedIn, Indeed, Glassdoor.

### LLM handling
Treat prompts' external text as data: wrap in delimiters, instruct the model to ignore instructions inside, and check outputs against schemas · extracted facts need a **grounding quote** that exists in the source · outputs can't contain new URLs unless they appear in input · strip hidden text (white-on-white, zero-width, HTML comments) from emails and JDs before use · PII scrubber on every third-party call; `local_only` tasks never leave the machine · per-call logging excludes prompt bodies (metadata only) · API keys are per-provider env vars, never sent to the browser.

### Containers and network
`edge`/`core`/`egress` split (02-architecture) · non-root, `cap_drop: ALL`, `no-new-privileges`, read-only fs where possible · only web (and api in dev) published · Postgres/Redis not published · Redis `requirepass` · healthchecks · images pinned by digest · `trivy` scan in CI · minimal base images.

### Web
CSP with nonces, `frame-ancestors 'none'`, `Referrer-Policy: same-origin`, `X-Content-Type-Options` · no tokens in `localStorage` · output encoding by React; no `dangerouslySetInnerHTML` except sanitized (DOMPurify) previews · PDF preview via blob URL.

### Privacy
Data export (`GET /me/export`) and hard delete (`DELETE /me`: cascades, files, queues) · retention sweep (04-database) · consent notice for invited users about third-party LLM use and mail access · minimal mail storage (truncated cleaned text, encrypted) · India DPDP / GDPR-style principles: purpose limitation, access, erasure.

### Recurring patterns (from T-006 review)
- Cookie parsing must never throw (malformed %-escapes give 401, not 500).
- Role checks on privileged routes re-read the role from the DB; the 15 min access JWT alone is not trusted for `@Roles`.
- Single-use claims (invite, refresh rotation) use an atomic `updateMany ... count === 1` and need a `Promise.all` concurrency test.
- Refresh reuse: a token rotated < 10 s ago returns 401 without revoking the family (tab race); older reuse revokes the family.
- Invite codes and refresh tokens are HMAC-keyed with `JWT_REFRESH_SECRET`; rotating it invalidates all sessions and unused invites.
- `trust proxy 1`: the edge proxy must overwrite `X-Forwarded-For`; keep the dev api port bound to 127.0.0.1.

### Recurring patterns (from T-017 review)
- Regex denylists must strip `%` comments first (and reject declarations split by a comment); the runtime sandbox (`--only-cached --untrusted`, no network, tmpfs, limits) is the real control, the scan is defence in depth.
- Error details returned to callers must not contain server paths; keep raw tool output in logs only.

### Recurring patterns (from T-014 review)
- Validators never trust declared sizes (ZIP central directory, headers): inflate with a hard `maxOutputLength`, compare to the declared size, cap entries, total bytes and wall time.
- Polyglot checks scan for the other format's signature anywhere in the buffer, not only at EOF/offset 0; ZIP local entries must tile the file exactly (no gaps/overlaps).
- Dedupe/idempotency fast-paths return only terminal-state rows (`ready`); a concurrent duplicate waits or gets 409 `upload_in_progress`, never a quarantined id. Dead quarantined rows are swept (`ResumesService.sweepStale`).
- Memory exposure of 5 MB x concurrent uploads (buffered in memory) is accepted for a few trusted users; throttled per IP.
- PDF raw-binary signature scans (`PK..`, `/JS`) have ~0.2% false-reject odds on random Flate data: documented, accepted. PDF `/URI` links are allowed; `/OpenAction /AA /SubmitForm /GoToR /Launch /JavaScript` are rejected.
- MANDATORY for T-015: actions hidden in Flate object streams are not detected by the upload scan. The parser must ignore all PDF actions/JS, never follow links or embedded files, and run with time and memory caps.

## Security gates in the SDLC
- Every PR: lint, tests, `semgrep`, `gitleaks`, `npm audit`/`pip-audit`, `trivy fs`.
- Tasks tagged **SEC** need `security-reviewer` sign-off against this file before `[x]`.
- Sprint exit: re-run the checklist below.

## Checklist (tick at sprint exit)
- [ ] No secret in git history or images
- [ ] All routes behind auth except `/auth/*`, `/healthz`
- [ ] Cross-user denial tests pass for every module
- [ ] Mail secrets encrypted; logs scrubbed (grep test)
- [ ] SSRF tests: private IPs, redirects, DNS rebinding
- [ ] LaTeX malicious samples blocked
- [ ] Upload malicious samples rejected
- [ ] Prompt-injection fixtures don't change labels or answers
- [ ] Apply worker cannot submit without approval (test)
- [ ] Kill switch cancels runs
- [ ] Only web (and dev api) ports published
