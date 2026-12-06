# DevMind AI — Backend Update Notes

This update is focused on backend hardening. The existing Express, Firebase Admin, Neon/PostgreSQL, Drizzle, GitHub, indexing worker, Gemini/Ollama, and RAG architecture is preserved. No database migration was added, and the frontend was not changed.

## Changes

1. **Validated request data is now used by controllers.** The validation middleware assigns Zod-parsed body and route parameters back to `req.body` and `req.params`. This makes trimming, coercion, defaults, and unknown-key stripping effective instead of merely checking the incoming values.
2. **Streaming AI errors no longer expose internal server details.** After an SSE response has started, server-side errors are logged with the request ID while clients receive a safe generic message. Expected 4xx messages remain actionable.
3. **Expanded log redaction.** Common authorization-header locations and credential-like fields are redacted to reduce the chance of logging provider/API credentials from nested request errors.
4. **Validated log-level configuration.** `LOG_LEVEL` is now documented and validated against supported Pino levels.
5. **Added regression tests** for parsed request data and safe streaming error messages.
6. **Firebase email verification is enforced by default.** API requests with valid but unverified Firebase ID tokens receive HTTP 403 (`EMAIL_NOT_VERIFIED`) before any DevMind account is created or synchronized. Set `REQUIRE_VERIFIED_EMAIL=false` only if you intentionally want to disable this policy.
7. **Sensitive route limits are per account.** Expensive AI, repository-connect, indexing-retry, and model-test routes share a 20-request / 15-minute limit per authenticated DevMind user rather than grouping users behind a shared IP.
8. **Upstream diagnostics are safer.** Model connectivity tests return generic provider failure messages instead of raw provider exceptions, and GitHub pull-request errors are mapped to safe client messages.

## Verification performed

- Backend test suite: **70 passed, 0 failed, 2 skipped** (72 total).
- JavaScript syntax check: all backend `src`, `tests`, and `scripts` JavaScript files passed.
- The two skipped tests exercise AST parsing and were skipped because `@babel/parser` was not available in this offline verification environment. It is declared in `server/package.json` / `server/package-lock.json`; a complete dependency install should enable them.

## Setup after extracting

From PowerShell:

```powershell
cd server
npm install
npm test
```

In another terminal:

```powershell
cd client
npm install
```

Keep your existing local `server/.env`, `client/.env`, and Firebase service-account JSON file. They are intentionally not included in this ZIP. Add `REQUIRE_VERIFIED_EMAIL=true` to `server/.env` (this is also the default if omitted). Users must verify their Firebase email before calling protected DevMind API routes. No Neon database change or new migration is required for this update.


## Phase 3 — indexing engine improvements

1. Added a bounded async worker pool for per-repository file indexing, controlled by `INDEXING_CONCURRENCY` (default 3, range 1–8).
2. Preserved per-file chunk replacement transactions and added cancellation checks before file processing, after GitHub fetch, and after embedding generation before writes.
3. Serialized progress persistence and throttled routine snapshots to avoid stale progress overwrites and excessive per-file database writes.
4. Progress now reports skipped unchanged/empty files, and repository `skipped_files` is updated with the measured count.
5. Added unit tests for concurrency bounds, stable result order, empty input, safe fallback concurrency, and early stop on mapper failure.

No database migration was added. Existing `.env` values remain valid; `INDEXING_CONCURRENCY` defaults to 3 when omitted.


## Phase 4 — RAG retrieval improvements

1. Added code-aware symbol and path hints for quoted identifiers, camelCase/PascalCase, snake_case, and repository file paths; ordinary prose continues through vector and PostgreSQL full-text retrieval.
2. Added exact symbol/path scoring to the keyword candidate query and retained semantic + keyword reciprocal-rank fusion.
3. Added semantic/keyword rank provenance to fused candidates.
4. Added overlap suppression and cross-file diversity selection with a fill pass for repositories whose relevant evidence is concentrated in one file.
5. Bounded optional reranker input per candidate and added support for common indexed-score and score-array response formats; fallback preserves the original ranking.
6. Added unit tests for code hint extraction, path patterns, RRF provenance, overlapping chunks, and result diversification.

No database migration or new external service is required. Reranking remains optional. Evaluate against the included 50-question dataset after indexing the target repository; live retrieval quality and latency must be measured in the user's configured environment.


## Phase 7 — database query-path optimization

- Added additive migration `0013_query_path_indexes.sql` for repository/file/line access and active case-insensitive symbol lookup.
- Consolidated repository chunk-count reads into one aggregate per list/status request; list aggregation is scoped to the current user's repositories.
- Added configured pool maximum to `/ready` diagnostics and documented combined API/worker connection sizing.
- Added regression tests. Apply with `cd server; npm run db:migrate`. Validate plans and index overhead on staging; no live Neon performance benchmark is claimed.
