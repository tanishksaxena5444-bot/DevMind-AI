# DevMind AI backend

See the [root README](../README.md) for setup, the [Firebase Authentication setup guide](../docs/FIREBASE_AUTH_SETUP.md), and the [API reference](../docs/API.md). This package provides the Express API, PostgreSQL migrations, GitHub indexing worker, AI/RAG services, and backend test suite.

- API: `npm run dev`
- Worker (separate process): `npm run worker`
- Migrations: `npm run db:migrate`
- Tests: `npm test`
- RAG evaluation: `EVAL_REPOSITORY_ID=<uuid> npm run evaluate`

Keep `.env` private. By default, protected API routes require a verified Firebase email (`REQUIRE_VERIFIED_EMAIL=true`). Start at least one worker process for indexing jobs to progress. Expensive AI, repository-connect, retry, and model-test routes share a 20-request / 15-minute per-user rate limit.


### Answer and citation evaluation

The chat API now asks the model to cite repository evidence inline as `[path/to/file.ext:L10-L20]`. After generation, the backend checks every detected path/line citation against the exact retrieved source chunks. The audit is returned with the answer, emitted in the streaming `done` event, and persisted with the message. A citation marked `verified` means its path and complete line range were present in retrieved evidence; it does **not** prove semantic faithfulness or that the cited code fully supports the claim. Missing and unsupported citations are surfaced separately in the chat UI.

To run the 50-question answer evaluation against a repository you own:

```bash
# From the server directory, after configuring .env and applying migrations
EVAL_REPOSITORY_ID=<repository-uuid> EVAL_USER_ID=<owner-user-uuid> npm run evaluate:answers
```

The script uses the configured embedding, retrieval, Gemini/Ollama generation and citation-audit paths. It writes `evaluation/answer-report.json` by default (override with `EVAL_ANSWER_OUTPUT`). It records retrieval recall and citation provenance metrics without storing generated answer text. Answer faithfulness remains a manual-review item; citation provenance is not a substitute for human evaluation. The script makes real model calls and may incur API usage or local Ollama compute.


### Database pool and operational settings

The API uses a bounded PostgreSQL pool. Optional settings (shown with defaults in `.env.example`) are:

- `DATABASE_POOL_MAX=10` — maximum connections per API/worker process (1–50).
- `DATABASE_CONNECTION_TIMEOUT_MS=10000` — maximum wait to establish a connection.
- `DATABASE_IDLE_TIMEOUT_MS=30000` — idle connection eviction time.
- `DATABASE_STATEMENT_TIMEOUT_MS=60000` — PostgreSQL-side statement execution limit.

Size the pool across *all* API and worker replicas so their combined maximum stays below the Neon/database connection budget. For example, one API process and one worker process with `DATABASE_POOL_MAX=10` can open up to 20 connections in total. `/health` is a liveness check; `/ready` checks database connectivity and reports safe pool pressure counters (`total`, `idle`, `waiting`, and configured `max`). A nonzero `waiting` count sustained over time is a signal to inspect query duration and total pool sizing before simply increasing the limit. The API returns an `X-Request-Id` header for correlating client reports with structured server logs. On SIGTERM/SIGINT, the API stops accepting connections and drains active requests for up to 10 seconds before forcing remaining HTTP connections closed.

### Query-path indexes

Migration `0013_query_path_indexes.sql` adds a repository/file/line B-tree index for file-scoped chunk operations and a partial expression index for case-insensitive active-symbol lookups. Both are idempotent and preserve existing rows. Run `npm run db:migrate` after updating; do not run `drizzle-kit push` against a production database as a substitute for the reviewed migration. Indexes add write/storage overhead, so validate their benefit on a staging clone with `EXPLAIN (ANALYZE, BUFFERS)` using representative repository sizes. No live Neon query-plan or latency claim is made by this package.


### Indexing throughput

Repository files are indexed with bounded concurrency. `INDEXING_CONCURRENCY` controls the maximum number of files processed simultaneously for one indexing job (default `3`, allowed `1`–`8`). Each file's chunk replacement remains transactional, cancellation is checked at file boundaries and before persisting embeddings, and job progress writes are serialized to prevent stale snapshots from overwriting newer progress. For machines running Ollama locally, start with `2` or `3`; lower the value if embedding requests compete for memory or CPU.


### RAG retrieval quality

Retrieval combines vector similarity with PostgreSQL full-text search (RRF), and now adds code-aware exact symbol and repository-path signals when a question contains identifiers such as `createUser`, `UserService`, or `src/controllers/auth.js`. Results are diversified across files and highly overlapping chunks are suppressed, with a second pass to fill the requested result count when evidence is concentrated in one file. The optional reranker receives bounded candidate text and falls back to base RRF ranking if unavailable. These changes improve retrieval signals and context diversity; they do not guarantee semantic answer correctness. Use the repository evaluation dataset to compare Recall@K, Precision@K, MRR, and latency before and after enabling a reranker.

## Read-only Neon database diagnostics

After migration `0013_query_path_indexes.sql` has been applied and the target repository is indexed, run a read-only diagnostic snapshot:

```powershell
$env:DB_DIAGNOSTICS_REPOSITORY_ID = "YOUR_REPOSITORY_UUID"
npm run diagnose:db
```

The script uses the existing `DATABASE_URL` from `server/.env`. It records database/server size, repository chunk and relationship counts, PostgreSQL table and index statistics, connection states, indexing-job counts, and `EXPLAIN` plans for representative semantic retrieval, full-text/symbol/path retrieval, related-file expansion, relationship lookup, and queue-claim queries. It does not run `EXPLAIN ANALYZE`, write rows, create indexes, run migrations, or collect SQL query text. The JSON report is written to `evaluation/db-diagnostics.json`; keep it private and inspect it before sharing. It includes repository name and operational metadata, but not the connection string or credentials.

Optional: if the Neon role has access to `pg_stat_statements`, the report also includes normalized query IDs and aggregate timing counters. The diagnostic gracefully marks this section unavailable if the extension is not enabled or permitted. Do not enable extensions or change Neon settings solely for this check without reviewing the plan/permissions first.

For an actual before/after comparison, preserve a diagnostics report from before applying migration `0013`, then rerun this script after migration and after normal application traffic. Compare plans, index scans, table sizes, dead tuples, connection states, and retrieval latency; `EXPLAIN` estimates alone are not measured execution times. For retrieval quality and live search latency, separately run the existing 50-question evaluation with `EVAL_REPOSITORY_ID`.

## RAG evaluation (Phase 9)

See [`../PHASE-9-RAG-EVALUATION.md`](../PHASE-9-RAG-EVALUATION.md) for the repository-derived smoke evaluation, Planora-specific labelled dataset preparation, retrieval metrics, and optional answer/citation review. Run these commands from `server` after setting `EVAL_REPOSITORY_ID` in your PowerShell session.
