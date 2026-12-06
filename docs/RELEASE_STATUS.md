# Release status — DevMind AI enhanced candidate

This is the current integrated source package. It is **not certified production-ready** because live infrastructure and dependency installation were unavailable during this run.

## Implemented in the source tree

- Existing React/Express/PostgreSQL/pgvector/Gemini/Ollama architecture retained.
- PostgreSQL durable indexing queue, independent worker, restart recovery, retry/backoff, owner-scoped job status/history, cooperative cancellation, heartbeat leases/stale-job recovery, and manual retry.
- Improved GitHub tree handling, transactional per-file chunk replacement, SHA skip, safe deletion reconciliation, partial/failure status and indexing metrics. The worker processes all supported files (no fixed 250-file cap). Deleted/ineligible files are removed only when the tree is complete; if a changed file fails refresh, its previous chunks are retained, marked stale, and excluded from retrieval.
- JavaScript/TypeScript Babel AST chunk extraction with safe heuristic fallback; language/symbol/branch/Git SHA metadata. Embedding input includes file, language, symbol, and line-range metadata.
- Import relationship extraction uses Babel AST for JavaScript/TypeScript when available (avoids comment/string false positives) and bounded language-specific fallbacks; persisted edges are resolved against indexed local files for direct dependency expansion.
- Hybrid vector + PostgreSQL web-style full-text + RRF retrieval, normalization, path/symbol relevance hints, deduplication, bounded direct-import context expansion, optional external cross-encoder reranking with stable RRF fallback. Source cards include symbol/language and relationship provenance.
- 50-question source-labeled evaluation dataset and baseline-vs-reranked metrics runner.
- Bounded repository context, untrusted-code prompt instructions, secret redaction, source citations with GitHub line links.
- Per-user Gemini/Ollama generation preference and fallback setting; model availability and connectivity test endpoints/UI.
- Read-only PR diff review, debugging assistant, source-grounded documentation generation, architecture relationship view, GitHub source preview, and indexing dashboard/job history.
- Security improvements: Firebase Authentication for sign-up/sign-in, Firebase Admin ID-token signature and revocation verification, safe Firebase UID-to-internal-user mapping, verified-email-only linking of legacy accounts, global rate limiting, CORS allowlist, request size limits, Helmet, parameterized SQL, Zod validation, generic server errors.
- Thirteen additive SQL migrations, updated docs, and environment examples.

## Local checks performed

| Check | Result |
|---|---|
| Backend JavaScript syntax (`node --check`) | 66 files passed |
| Backend unit tests | 10 focused Firebase authentication/migration tests passed; full suite not rerun after Firebase conversion |
| Frontend JS/JSX syntax parsing | 40 files parsed successfully with the globally available TypeScript parser |
| ZIP archive integrity | Verified after package creation |
| Dependency installation | Timed out; registry access unavailable |
| Vite production build | Not run |
| Babel AST parser execution | Not run; package could not be installed in this environment |

## Required before production

1. Run `npm install` in `server/` and `client/` and complete the Vite production build.
2. Apply migrations `0001`–`0013` to a staging database clone; inspect indexes and existing records. Configure Firebase Web App and Admin SDK credentials before testing sign-in.
3. Configure GitHub, Neon, Ollama, and Gemini and test public/private repos, API limits, large trees, incremental changes, deletions, failures, worker restart, cancellation, and retry.
4. Index the exact DevMind AI repository revision and run `EVAL_REPOSITORY_ID=<uuid> npm run evaluate` from `server/`. Review generated answers and citations manually; do not use the sample dataset to claim performance on a different code revision.
5. Test PR reviewer, debug assistant, documentation generator, model fallback, source preview, and authorization with browser E2E tests.
6. Run load tests and verify deployment health/readiness, logs, backups, and restore procedures.

## Explicitly incomplete or limited

- AST parser is currently for JavaScript/TypeScript only; unsupported syntax falls back to heuristic chunking. The parser dependency is declared, but its execution path could not be run in this offline environment.
- Import graph now resolves supported relative JavaScript/TypeScript imports and Python dotted modules against indexed paths and expands one-hop dependencies. It does not include a complete call graph, inheritance graph, package alias resolver, or type-aware graph traversal. JavaScript/TypeScript AST relationship extraction and AST chunk extraction remain unexecuted here because Babel parser installation is unavailable.
- Cross-encoder is an optional external endpoint, not bundled or live-verified. When unavailable or malformed, retrieval preserves the original RRF ordering.
- Evaluation reports retrieval metrics; answer faithfulness and citation accuracy require manual review.
- Firebase SDK manages browser authentication persistence and token refresh. The backend checks Firebase token revocation. Firebase Admin service-account credentials must remain private; no service-account key belongs in the frontend.
- PR review is read-only; it does not publish review comments, change files, or merge PRs.
- The explorer previews files and highlights syntax but does not yet provide branch selection or a full symbol-level tree.
- The AI debugging endpoint's undefined repository reference was fixed. The configured embedding dimension is now validated against the existing `vector(768)` database schema.
- No live database, external provider, browser E2E, load, or production deployment test has been run.


## Phase 4 — answer quality and citation provenance

- Added deterministic validation of model-authored `[path:Lx-Ly]` citations against retrieved file/line ranges.
- Exposes citation audit status in non-streaming responses and streaming completion events; persists audits on assistant messages.
- Added an answer-evaluation runner for the 50-question dataset. It measures retrieval recall and citation provenance while keeping semantic faithfulness as a manual review requirement.
- Added migration `0011_message_citation_audit.sql`. Run the normal database migration command before using the new persistence field.
- Automated citation-audit unit tests cover verified, missing, unsupported-path, out-of-range, mixed, and reversed citations.
- Live PostgreSQL migration, connected-repository evaluation, and live Gemini/Ollama quality remain environment-dependent and are not claimed as executed here.


## Phase 5 — operational reliability and performance safeguards

- Added bounded PostgreSQL pool configuration (`DATABASE_POOL_MAX`, connection/idle timeouts, and server-side statement timeout) with conservative defaults and validation.
- Replaced the non-cancelling Gemini `Promise.race` timeout with `AbortSignal.timeout` and the SDK abort signal, so timed-out generation requests are cancelled rather than left running in the background. Streaming generation uses the same combined cancellation/timeout behavior.
- Added server-generated request correlation IDs (`X-Request-Id`) and includes the ID in API error payloads and structured error logs.
- Added graceful API shutdown: readiness flips to unavailable, new HTTP connections stop, idle connections close, active requests get a bounded drain window, remaining connections are force-closed, and the PostgreSQL pool is closed once.
- Expanded readiness output with safe connection-pool pressure counters (`total`, `idle`, `waiting`).
- Added deterministic tests for idempotent graceful shutdown and forced connection draining.

### Phase 5 verification limits

- These changes are covered by syntax checks and dependency-free unit tests in this environment.
- Live database pool saturation, Gemini SDK cancellation against the provider, HTTP load, and deployment termination behavior still require staging infrastructure and credentials; they are not claimed as tested here.


## Phase 6 — regression coverage and provider failure handling

- Refactored AI provider orchestration behind an injectable service factory. Runtime defaults remain Gemini/Ollama plus the existing per-user preferences; the factory allows provider behavior to be tested without network access or database credentials.
- Added deterministic tests for selected-provider success, configured fallback, disabled fallback, missing Gemini credentials, dual-provider failure, and streaming fallback behavior. Streaming never switches providers after partial output has been sent, and caller cancellation is never retried against another provider. Dual-provider failures now preserve the fallback error as `cause` and use a stable `AI_PROVIDERS_UNAVAILABLE` code instead of mutating the original error object.
- Added request-correlation middleware tests proving that each request receives a fresh server-generated UUID and that a client-supplied `X-Request-Id` value is not trusted.
- Existing tests continue to cover repository file selection, stale-file reconciliation, chunk metadata, import relationships, citation verification, SQL ownership guards, retrieval ranking, provider fallback, request IDs, and graceful shutdown. Firebase identity mapping now has focused tests.

### Phase 6 verification

- Pre-Firebase Phase 6 backend baseline: **55 passed, 0 failed, 2 skipped**. This baseline predates the Firebase conversion and is not a verification of the latest authentication changes.
- Backend JavaScript syntax checks: run separately across `server/src`, `server/tests`, and `server/scripts`.
- No live Gemini/Ollama calls, Neon/PostgreSQL integration tests, GitHub indexing against a real repository, browser E2E tests, frontend production build, or load tests were executed. These remain staging/CI verification tasks; this package is not being represented as production-certified.


## Firebase Authentication conversion

- Replaced the custom JWT/password authentication flow with Firebase Authentication on the React client (Email/Password provider) and Firebase Admin ID-token verification on the Express API.
- Client sessions and token refresh are managed by the Firebase SDK. REST requests and streaming requests send a current Firebase ID token as the Bearer credential.
- Added `GET /api/auth/me`; protected API middleware verifies token signature, project/audience, expiry, and revocation before resolving the Firebase UID to DevMind's internal UUID user record.
- Added migration `0012_firebase_auth.sql`: makes `password_hash` nullable for Firebase-managed users and adds a unique Firebase UID mapping. Repository, conversation, indexing-job, and feedback ownership foreign keys remain on the existing internal UUID. Legacy account linking by email is allowed only when Firebase marks the email as verified.
- Added Firebase Web App and Admin SDK setup documentation and environment examples. Removed the backend bcrypt/JWT dependencies.

### Firebase conversion verification

- Focused Firebase authentication and migration tests: **10 passed, 0 failed**.
- Backend source/test/script JavaScript syntax checks: **66 files passed**; frontend JS/JSX parser: **40 files parsed with no syntax errors**.
- Full backend suite was not rerun after this conversion because package installation timed out in this environment; the earlier Phase 6 result predates these Firebase changes.
- No live Firebase project, Firebase Admin credentials, real sign-in, Neon migration, or browser production build was available for verification. Complete the setup in `docs/FIREBASE_AUTH_SETUP.md` and run both `npm install` commands before local end-to-end testing.

## Phase 2 — security hardening (Firebase backend)

- Protected API access now requires `email_verified=true` by default. A valid but unverified Firebase token receives HTTP 403 (`EMAIL_NOT_VERIFIED`) before the backend creates or synchronizes an internal DevMind user. The policy can be intentionally disabled with `REQUIRE_VERIFIED_EMAIL=false`; the default is secure (`true`).
- Bearer credentials larger than 8 KiB are rejected before Firebase verification.
- Expensive AI, repository-connect, indexing-retry, and model-connectivity-test routes now share a 20-request / 15-minute limiter keyed to the authenticated DevMind user ID.
- Model connectivity test responses no longer return raw provider exception messages. GitHub pull-request upstream failures are mapped to safe, actionable client messages while detailed errors remain in server logs.
- Updated Firebase setup, environment, security, and backend update documentation. No database migration or frontend change is required.

### Phase 2 verification

- Backend unit tests: **70 passed, 0 failed, 2 skipped** (72 total). The skipped cases require `@babel/parser`, which could not be installed in the offline verification environment although it remains declared in the lockfile.
- JavaScript syntax checks passed across `server/src`, `server/tests`, and `server/scripts`.
- A complete dependency install and Express runtime smoke test could not be completed in this environment; run `npm install` in `server/` locally before end-to-end testing.
- Live Firebase, Neon, GitHub, Gemini/Ollama, browser E2E, and load tests remain staging tasks.


## Phase 3 indexing update

Bounded per-repository file concurrency and serialized progress writes are implemented. Unit tests for the concurrency helper are included. Live GitHub/Ollama throughput and cancellation behavior still require validation against a configured development environment; no performance gain is claimed without a benchmark.


## Phase 4 RAG update

Code-aware symbol/path search signals, cross-file result diversification, overlap suppression, and bounded optional reranker inputs are implemented with unit tests. This is a retrieval-quality engineering update, not a claim of measured Recall@K/MRR improvement. Run the repository evaluation dataset on a freshly indexed target repository to quantify impact.


## Phase 7 — database query-path optimization

- Added migration `0013_query_path_indexes.sql`: a composite `(repository_id, file_path, start_line)` index for repository/file-scoped chunk access and a partial expression index on `(repository_id, lower(symbol_name))` for active symbol matches. Both are idempotent and represented in the Drizzle schema.
- Repository list/status responses now calculate chunk and embedded-chunk counts from a single aggregate instead of issuing two correlated count subqueries per repository. The list aggregate is scoped to repositories owned by the authenticated user.
- Readiness now reports the configured pool maximum alongside total, idle, and waiting connection counts. Documented the combined API + worker connection budget and staging query-plan validation.
- Added deterministic regression tests for migration registration/index definitions and the owner-scoped aggregate query.

### Phase 7 verification limits

- Index creation and query-plan improvements have not been measured against the user's live Neon database. Run migration `0013` and compare representative `EXPLAIN (ANALYZE, BUFFERS)` plans on a staging clone before claiming a latency improvement.
- No pool-size increase, cache, extension, or new infrastructure was introduced.

## Database diagnostics follow-up

A read-only diagnostic runner is available as `npm run diagnose:db` from `server/`. Set `DB_DIAGNOSTICS_REPOSITORY_ID` to an indexed repository UUID. It captures PostgreSQL table/index/connection statistics and estimated `EXPLAIN` plans for the application's primary database query paths. It does not execute analyzed plans or mutate the database. A live performance conclusion still requires running it against the user's Neon database and comparing reports before/after normal traffic.
