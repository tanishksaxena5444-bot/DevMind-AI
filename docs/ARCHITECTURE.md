# DevMind AI architecture audit and implementation notes

## Existing architecture preserved

- **Client:** React 18 + Vite, React Router, Tailwind, auth/chat/repository/theme contexts.
- **API:** Express 5 CommonJS, Firebase Admin ID-token middleware, Zod validation, Pino, Helmet, CORS, rate limiting.
- **Data:** Neon/PostgreSQL via `pg`, Drizzle schema, additive SQL migrations, pgvector and PostgreSQL full-text search.
- **AI:** Gemini and Ollama generation; Ollama embeddings; SSE chat.
- **GitHub:** repository/tree/contents APIs, SHA-based incremental indexing.

## Audit findings and fixes

| Area | Original issue / risk | Implementation in this delivery | Remaining limitation |
|---|---|---|---|
| Queue | In-memory indexing promise lost on restart | PostgreSQL durable jobs, `SKIP LOCKED`, retries/backoff, worker heartbeats/stale-job recovery, job history, cancel/retry endpoints, bounded per-job file concurrency and serialized progress snapshots | Cancellation is cooperative at file boundaries; in-flight GitHub/Ollama calls settle before the worker exits the job |
| Index state | Could mark ready despite failures/zero chunks | Explicit status states; zero chunks fails; failures/truncated/deferred files mark partial | Detailed per-file error history is not stored as a separate table |
| GitHub trees | Truncated recursive tree could lead to unsafe deletion | Walk subtrees by SHA; preserve old chunks and skip reconciliation when still incomplete; compare against all blob paths, not only capped candidate set | A single subtree response that is itself truncated remains partial because GitHub does not paginate tree entries |
| Incremental indexing | Risk of deleting valid old chunks before replacement | Per-file chunk replacement transaction after successful fetch and embedding; SHA skip; complete-tree-only deleted-file cleanup | No persistent per-file indexing manifest or branch history table |
| Observability | No indexing counts/history in UI | Failed/skipped/duration/last-indexed fields; job history endpoint and Knowledge Base dashboard | No centralized metrics exporter or alerting integration |
| Chunking | Heuristic line windows only | Babel AST-aware JavaScript/TypeScript extraction with bounded fallback; symbol metadata migration | Other language parsers, type-aware resolution, and complete method/call graph are not included; AST package path not executed in this offline verification environment |
| Relationships | No persisted source graph | Import/specifier edges persisted for JS/TS, Python, Go, Java/Kotlin, Rust; JS/TS extraction is AST-aware when Babel is installed; supported relative imports and Python dotted modules resolve against indexed paths for one-hop retrieval expansion | No complete call/inheritance graph, package alias resolver, or type-aware graph traversal |
| Retrieval | Vector + FTS + RRF only | Query normalization, code-aware identifier/path search hints, semantic + keyword RRF with rank provenance, overlapping-chunk suppression, cross-file result diversification, bounded one-hop import expansion, optional bounded-input cross-encoder; safe fallback preserves RRF if reranker fails | Cross-encoder service is external and has not been live-tested; graph expansion is direct-import only; retrieval gains require evaluation on the target repository |
| Evaluation | No curated benchmark | 50 labeled questions for this repository; baseline-vs-reranked runner; Recall@K, Precision@K, MRR, latency | Requires indexing this repository revision and `EVAL_REPOSITORY_ID`; no score is fabricated; faithfulness/citation accuracy manual |
| AI grounding | Context unbounded; potential prompt injection and secret leakage | Bounded context; repository treated as untrusted; secret redaction; evidence-limited prompts; source line metadata and GitHub links | Secret patterns are heuristic and cannot guarantee detection of all credentials |
| AI providers | Fixed provider preference | Per-user Gemini/Ollama preference, fallback toggle, model status/connectivity UI | API keys and model versions remain server-admin configured; no per-user credential vault |
| Advanced workflows | No PR review/debug/docs/architecture tools | Read-only PR diff review, debugging retrieval, source-grounded docs generation, import graph endpoint/UI | AI output must be reviewed; PR line numbers only when identifiable from diff; no auto-write/merge |
| Explorer | Flat indexed file inventory | Source preview from GitHub with path validation, file filtering, syntax highlighting, citation links | No branch picker or full AST symbol tree |
| Security | Firebase ID-token verification and owner-scoped data access | Firebase Admin verifies ID tokens and revocation; Firebase UID maps to stable internal DevMind UUIDs; global limits, body limits, exact CORS allowlist, Helmet, generic errors, secret redaction | Firebase SDK manages client persistence and refresh; admin credentials must remain server-side |
| Deployment | No dependency readiness | `/health` liveness, `/ready` database check, separate API/worker docs, additive migrations | No live deployment, load test, backup restore, or production environment validation performed |

## Queue architecture

```mermaid
flowchart LR
  UI[React] --> API[Express API]
  API -->|transactional enqueue| PG[(PostgreSQL)]
  PG -->|FOR UPDATE SKIP LOCKED| W[Separate worker]
  W --> GH[GitHub REST]
  GH --> CH[AST-aware / fallback chunker]
  CH --> EMB[Ollama embeddings]
  EMB -->|transactional file replacement| PG
  API -->|owner-scoped job status/history| UI
```

PostgreSQL is the durable queue; Redis/BullMQ was not introduced because the existing deployment uses Neon and `SKIP LOCKED` provides the required multi-worker claiming without another service.

## RAG pipeline

```mermaid
flowchart TD
  Q[Question] --> N[Normalize]
  N --> V[Vector retrieval]
  N --> F[PostgreSQL full-text retrieval]
  V --> R[RRF fusion + dedup + relevance gate]
  F --> R
  R --> X[Optional external cross-encoder]
  X --> C[Bounded context + secret redaction]
  C --> L[Per-user selected LLM + optional fallback]
  L --> S[Answer + source citations]
```

## Database migrations

- `0001_init.sql`: base schema, pgvector and core indexes.
- `0002_repair_existing_databases.sql`: compatibility repair for older installations.
- `0003_persistent_index_jobs.sql`: durable indexing jobs.
- `0004_code_intelligence_metadata.sql`: code language/symbol/branch metadata and import relationship table.
- `0005_indexing_observability.sql`: failed/skipped counts, duration and last-indexed timestamp.
- `0006_ai_preferences.sql`: per-user provider/fallback preferences.
- `0007_index_job_cancellation.sql`: cooperative running-job cancellation flag.
- `0008_index_worker_heartbeat.sql`: worker lease heartbeat and stale-job recovery index.
- `0009_preserve_stale_file_revisions.sql`: preserves failed-refresh source revisions while excluding them from retrieval.
- `0010_auth_token_revocation.sql`: legacy migration retained for existing databases; Firebase now owns authentication sessions.
- `0011_message_citation_audit.sql`: stores citation audit details with assistant messages.
- `0012_firebase_auth.sql`: makes password hashes optional for Firebase-managed accounts and adds a unique Firebase UID mapping.

All migrations are additive and use `IF NOT EXISTS` where appropriate. Apply to a staging clone and back up production before rollout.

## Verification status

Local verification in this environment: backend JavaScript syntax checks passed for 55 files; backend unit tests passed (35 passed, 2 skipped); frontend JS/JSX syntax transpilation passed for 39 files using the globally available TypeScript transpiler. ZIP integrity is checked when the phase archive is created. Dependency installation timed out because package registry access was unavailable, so the Vite production build and installed Babel AST parser path were not executed here.

Not verified: Neon migrations against a real database, GitHub private/rate-limit behavior, Ollama/Gemini generation and embedding, external reranker, browser E2E, production deployment, load, memory, and backup restoration. See `RELEASE_STATUS.md`.


## Phase 3 indexing throughput

- Files within one repository job are processed with a bounded async worker pool (`INDEXING_CONCURRENCY`, default 3, range 1–8).
- Progress snapshots are serialized and periodically persisted, avoiding out-of-order updates when files complete concurrently.
- Cancellation is checked before file work, after GitHub fetch, and after embedding generation before chunk persistence.
- Per-file chunk replacement remains transactional. Stale-file reconciliation starts only after all scheduled file tasks settle.
- Concurrency is intentionally conservative for local Ollama deployments; tune down to 1–2 on memory-constrained machines.


## Phase 4 RAG retrieval update

- Query parser extracts only code-shaped hints (quoted identifiers, camelCase/PascalCase, snake_case, and file paths); ordinary prose remains handled by PostgreSQL full-text search and embeddings.
- Keyword ranking boosts exact symbol matches and path-like matches while retaining the hybrid semantic/keyword RRF flow.
- RRF records semantic and keyword rank provenance for diagnostics.
- Result selection suppresses highly overlapping chunks and prefers cross-file evidence, then fills remaining slots from concentrated files when needed.
- Optional reranker input is bounded to 6,000 characters per candidate and accepts common indexed-score and score-array responses. On timeout/invalid output, base ranking is preserved.
- No schema migration is required. Validate relevance with `npm run evaluate` against an indexed repository; no retrieval score improvement is claimed without running the dataset against your own Neon/Ollama/Gemini setup.


### Database query paths and pool sizing

Repository summary endpoints aggregate chunk and embedding counts together. The owner list query restricts the aggregate to the authenticated user's repositories. Migration `0013_query_path_indexes.sql` supports repository/file/line access and active case-insensitive symbol lookup. The API and worker each own an independent PostgreSQL pool; size `DATABASE_POOL_MAX` against the sum of all running process/replica maxima. `/ready` exposes pool total, idle, waiting, and configured maximum.
