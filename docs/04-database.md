# 04 Database (Postgres 16 + pgvector, Prisma)

Rules: UUID PKs · `created_at/updated_at` everywhere · `user_id` on every user-owned table (R9) · soft-delete only where noted · vectors via `Unsupported("vector(384)")` and raw SQL (G-03). Embedding model: `bge-small-en-v1.5` (384-d, CPU).

## Tables
| Table | Key columns | Notes / indexes |
|---|---|---|
| `users` | email (unique), password_hash (argon2id), role (`admin|user`), invite_used | |
| `refresh_tokens` | user_id, token_hash, family_id, expires_at, revoked_at | reuse of a revoked token revokes the family |
| `invites` | code_hash (unique), created_by (cascade), used_by (set null), used_at, expires_at | owner is `created_by`, no user_id |
| `profiles` | user_id (unique), master JSONB (JSON Resume), preferences JSONB, work_auth JSONB | GIN on preferences |
| `resumes` | user_id, name, source (`upload|builder`), data JSONB, parse_report JSONB, version | |
| `resume_variants` | resume_id, job_id, data JSONB, diff JSONB, accepted_at | |
| `templates` | owner_id nullable (system if null), name, tex_source, ats_safe bool, validated_at | |
| `render_artifacts` | resume_id|variant_id, template_id, pdf_path, sha256, parse_health | |
| `companies` | name, domain (unique), ats_type, ats_token, careers_url | |
| `crawl_sources` | company_id, kind (`ats_api|jsonld|sitemap|feed|aggregator`), url, tier, next_run_at, fail_count, enabled | idx (enabled, next_run_at) |
| `crawl_runs` | source_id, started_at, finished_at, found, new, closed, error | |
| `job_postings` | company_id, source_id, external_id, canonical_url (unique), title, description, location JSONB, countries text[], work_mode, salary_min/max/currency, seniority, posted_at, closed_at, apply_url, ats_type, eligibility JSONB, content_hash, embedding vector(384) | HNSW on embedding (cosine); idx (closed_at, posted_at desc); GIN countries |
| `job_matches` | user_id, job_id, score, factors JSONB, flags JSONB, state | unique (user_id, job_id); idx (user_id, score desc) |
| `job_feedback` | user_id, job_id, action (`save|ignore|apply|click`) | feeds the ranker later |
| `applications` | user_id, job_id nullable, company, role, status, resume_variant_id, applied_at, source (`apply|manual|mail`) | idx (user_id, status) |
| `application_events` | application_id, type, from_status, to_status, source (`user|worker|mail`), evidence JSONB, at | append-only |
| `apply_runs` | user_id, job_id, application_id, state, ats_type, schema JSONB, screenshots JSONB, error, step | idx (user_id, state) |
| `apply_questions` | run_id, qkey (hash), label, type, options JSONB, answer, answer_source (`profile|bank|llm|user`), sensitive, approved | |
| `answer_bank` | user_id, canonical_key, question_text, answer, sensitive, embedding vector(384) | HNSW |
| `mail_connections` | user_id, provider, host, username, secret_enc (AES-GCM), state, last_uid, uidvalidity, last_sync_at, last_error_code | |
| `mail_messages` | connection_id, user_id, message_id (unique per connection), from_domain, subject, received_at, cleaned_text_enc (truncated 4k), label, confidence, tier (`rule|ml|llm|user`), entities JSONB, evidence, application_id | idx (user_id, received_at desc) |
| `mail_label_log` | message_id, tier, label, confidence, disagreed bool, final_label, weight | training and eval data |
| `notifications` | user_id, type, payload JSONB, read_at | |
| `llm_calls` | user_id nullable, provider, model, task, tokens_in/out, latency_ms, outcome, fallback_reason | partition monthly if large |
| `audit_log` | user_id (nullable, set null on user delete), action, ref, ip_hash, at | auth, connection and apply events; in the baseline migration |

## Retention (nightly `retention-sweep`)
`mail_messages.cleaned_text_enc` 90 d (labels and entities kept) · `llm_calls` 60 d · `crawl_runs` 30 d · closed `job_postings` 180 d (keep those linked to applications) · `apply_runs.screenshots` 30 d · `audit_log` 365 d.

## Migrations
Prisma migrate; extension `CREATE EXTENSION IF NOT EXISTS vector;` in the first migration; vector indexes in raw-SQL migration files, named `NNN_vector_indexes.sql`. Never edit an applied migration (add a new one).

## Query notes
Matching: pre-filter by hard filters (country, work_mode, closed_at is null, posted_at window) then `ORDER BY embedding <=> $profile_vec LIMIT 200`, then rescore in `ai /match/score`.
