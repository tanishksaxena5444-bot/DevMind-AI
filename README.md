# DevMind AI

**Repository-aware engineering intelligence** — connect a GitHub repository, index its code, search across semantic and lexical signals, and ask grounded questions with source citations. DevMind keeps the existing React + Express + PostgreSQL/pgvector + Gemini/Ollama architecture.

## 🚀 Live Demo

- **Frontend:** [DevMind AI](https://dev-mind-ai-chi.vercel.app)
- **Backend API:** [Render API](https://devmind-ai-pcy6.onrender.com)
- **API Health Check:** [Health Check](https://devmind-ai-pcy6.onrender.com/health)

## Capabilities

- Firebase Authentication for account registration and login; repository, conversation, job, source-file, and feedback operations remain scoped to the authenticated DevMind user.
- Durable PostgreSQL indexing queue with a separate worker, job history, progress, retries with exponential backoff, restart recovery, cancellation at file boundaries, and manual retry.
- GitHub tree fallback for large/truncated recursive trees; SHA-based incremental indexing; transactional per-file chunk replacement; safe deletion reconciliation only after a complete tree inventory, preservation of the last good revision when a changed file fails (marked stale and excluded from retrieval), and full supported-file processing without a fixed 250-file cap.
- Indexing states and observability: pending, queued, indexing, partially completed, ready, failed, cancelled; indexed/failed/skipped files, chunks, duration, and last successful index time.
- JavaScript/TypeScript AST-aware chunk extraction through `@babel/parser`, with symbol metadata for functions, classes, methods, interfaces, types and constants. Other languages and parser failures use a bounded structural/line-window fallback.
- Source-derived import relationships for JavaScript/TypeScript, Python, Go, Java/Kotlin, and Rust. The architecture view displays extracted import edges; it does not claim a complete call graph or compiler-grade dependency resolution.
- Hybrid retrieval: pgvector cosine similarity + PostgreSQL full-text search + reciprocal-rank fusion, query normalization, deduplication, repository isolation, relevance gating, and optional external cross-encoder reranking.
- Gemini/Ollama per-user generation preference, configurable fallback, streaming, evidence-limited prompts, bounded context, secret redaction, and clickable GitHub citations.
- AI debugging assistant, GitHub pull-request diff reviewer (read-only), source-grounded documentation generator, architecture relationship explorer, repository source viewer, indexing dashboard, and model connectivity settings.
- Evaluation runners for 50 source-grounded DevMind questions: baseline-vs-reranked retrieval metrics plus live answer generation and citation-provenance audits. The chat UI flags missing or unsupported path/line citations; semantic answer faithfulness remains a manual-review metric.
- Helmet, strict configurable CORS, global and sensitive-route rate limits, Zod validation, request-size limits, parameterized SQL, generic production errors, Pino logging, and secret redaction in LLM context.

## Architecture

```mermaid
flowchart LR
  U[React + Vite] -->|Firebase ID token / REST / SSE| API[Express API]
  API --> AUTH[Firebase Admin verification + ownership + validation]
  API --> DB[(Neon PostgreSQL + pgvector)]
  API --> GH[GitHub REST API]
  DB -->|durable jobs| W[Separate indexing worker]
  W --> GH
  W --> CH[AST-aware / fallback chunker]
  CH --> EMB[Ollama embeddings]
  EMB --> DB
  API --> RET[Vector + full-text + RRF]
  RET --> RR[Optional cross-encoder]
  RR --> LLM[User-selected Gemini / Ollama]
  LLM -->|SSE tokens + citations| U
```

## Requirements

- Node.js 24.12.0 or newer (matches the locked Firebase Admin dependency tree)
- Firebase project with Email/Password Authentication enabled
- PostgreSQL with pgvector (Neon recommended)
- GitHub token with least-privilege repository read access for private repositories and higher public API rate limits
- Ollama reachable by the backend, with `nomic-embed-text` pulled; `qwen2.5:3b` is the default local generator
- Gemini API key optional; without it, Ollama is the generation provider

## Local setup

### 1. Database

Create a PostgreSQL database with pgvector support. The API and worker apply additive SQL migrations `0001`–`0013` on startup. Back up existing production databases before deploying schema changes. To apply explicitly: `cd server && npm run db:migrate`.

### 2. Backend

```bash
cd server
cp .env.example .env
npm install
npm run dev
```

Set `DATABASE_URL`, configure Firebase Admin credentials in `server/.env`, and configure Firebase Web App values in `client/.env` as described in [Firebase Auth setup](docs/FIREBASE_AUTH_SETUP.md). Set `GITHUB_TOKEN` for private repository access. Add `GEMINI_API_KEY` if Gemini should be available. Do not commit `.env`.

In a second terminal, run the independent indexing worker:

```bash
cd server
npm run worker
```

Without the worker, indexing requests are persisted but remain queued.

### 3. Ollama

```bash
ollama pull nomic-embed-text
ollama pull qwen2.5:3b
```

The database schema is fixed at 768 vector dimensions; `EMBEDDING_DIMENSIONS` must remain `768` and startup validation rejects incompatible values.

### 4. Frontend

```bash
cd client
cp .env.example .env
npm install
npm run dev
```

Configure `client/.env` with the Firebase Web App settings from [Firebase Auth setup](docs/FIREBASE_AUTH_SETUP.md), then open `http://localhost:5173`, create an account, connect a GitHub repository, and wait for indexing. Ask questions in chat or use Codebase intelligence for debugging, PR review, architecture relationships, and documentation.

## Environment

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `5000` | API port |
| `DATABASE_URL` | required | PostgreSQL connection string |
| `DATABASE_SSL` | `true` | Verified TLS for PostgreSQL |
| `FIREBASE_PROJECT_ID` | Firebase project ID | Project used by Firebase Admin token verification |
| `FIREBASE_SERVICE_ACCOUNT_PATH` | optional | Path to Firebase Admin service-account JSON (or use Application Default Credentials) |
| `REQUIRE_VERIFIED_EMAIL` | `true` | Require Firebase `email_verified=true` before protected API access; set `false` only to disable intentionally |
| `CLIENT_ORIGIN` | `http://localhost:5173` | One or comma-separated allowed origins |
| `GITHUB_TOKEN` | empty | GitHub REST API access |
| `GEMINI_API_KEY` | empty | Enables Gemini provider |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Gemini model |
| `OLLAMA_URL` | `http://localhost:11434` | Ollama base URL |
| `OLLAMA_GENERATION_MODEL` | `qwen2.5:3b` | Local generator |
| `OLLAMA_EMBEDDING_MODEL` | `nomic-embed-text` | Embedding model |
| `EMBEDDING_DIMENSIONS` | `768` | Vector size; must match DB schema |
| `CHUNK_SIZE` | `120` | Fallback chunk line bound |
| `CHUNK_OVERLAP` | `10` | Fallback chunk overlap |
| `TOP_K` | `20` | Candidate retrieval cap |

The worker processes the full supported file inventory returned by GitHub. There is no fixed 250-file truncation; indexing may take longer for large repositories and is retried through the durable job queue when transient provider failures occur.
| `AI_TIMEOUT_MS` | `45000` | AI/embedding request timeout |
| `OLLAMA_NUM_PREDICT` | `1024` | Ollama output token cap |
| `RERANKER_URL` | unset | Optional compatible reranker endpoint |
| `RERANKER_API_KEY` | empty | Optional reranker bearer token |
| `RERANKER_TIMEOUT_MS` | `5000` | Reranker timeout |

Model provider and fallback preference are stored per user. Provider API keys and Ollama credentials are configured only on the server; they are never returned to the browser.

## API overview

All API routes are prefixed with `/api`. All routes except `/health` and `/ready` require `Authorization: Bearer <Firebase ID token>`.

| Method | Endpoint | Description |
|---|---|---|
| GET | `/auth/me` | Returns the current Firebase-authenticated DevMind account |
| GET/POST | `/repositories`, `/repositories/connect` | List/connect repositories |
| GET | `/repositories/:id/status`, `/repositories/:id/files`, `/repositories/:id/source` | Owner-scoped status, file inventory, source preview |
| GET | `/repositories/:id/jobs`, `/indexing-jobs/:jobId` | Indexing history and job status |
| POST | `/repositories/:id/reindex` | Queue a full re-index |
| POST | `/indexing-jobs/:jobId/cancel`, `/indexing-jobs/:jobId/retry` | Cancel queued/running job at a file boundary; retry failed/cancelled job |
| GET | `/repositories/:id/architecture` | Extracted import relationship edges |
| POST | `/ai/ask`, `/ai/ask/stream` | Grounded chat and SSE chat |
| POST | `/ai/debug` | Stack trace investigation |
| POST | `/ai/review-pr` | Read-only GitHub pull request review |
| POST | `/ai/docs` | Source-grounded documentation generation |
| GET/PUT | `/ai/models`, `/ai/models/preferences` | Provider availability and per-user generation preference |
| POST | `/ai/models/test` | Test configured provider connectivity |
| POST | `/search` | Hybrid code search |
| GET/DELETE | `/conversations` | List or delete owned conversations |
| POST | `/feedback` | Submit feedback for an owned assistant answer |
| GET | `/health`, `/ready` | Liveness and database readiness |

## Evaluation

The included `server/evaluation/devmind-ai-50-questions.json` contains 50 questions with expected relevant paths for this codebase. Connect and index this DevMind AI repository first, then set its repository UUID:

```bash
cd server
EVAL_REPOSITORY_ID=<your-connected-repository-uuid> npm run evaluate
```

PowerShell: `$env:EVAL_REPOSITORY_ID="<your-connected-repository-uuid>"; npm run evaluate`.

The script runs baseline RRF and configured reranker retrieval over the same dataset, prints a report, and writes `evaluation/report.json`. For generation and citation-provenance evaluation, also set `EVAL_USER_ID` to the owner account UUID and run `npm run evaluate:answers`; it writes `evaluation/answer-report.json` and reports citations that match the exact retrieved path/line evidence. These scripts make real retrieval/model calls. They will not invent metrics. The evaluation data is valid only against the corresponding repository revision; adjust labels if your indexed code differs. Semantic faithfulness still requires human review.

## Tests and CI

```bash
cd server
npm test
```

GitHub Actions installs backend/frontend dependencies, runs backend tests and syntax checks, and builds the frontend. A full frontend build, live migration, live Neon/GitHub/Ollama/Gemini tests, load test, and deployment test must be run in an environment with network access and the required credentials. Do not treat unit tests as proof of production readiness.

## Operations and limitations

- Deploy the API and indexing worker as separate services. `/health` is liveness; `/ready` checks database connectivity.
- The worker uses PostgreSQL `FOR UPDATE SKIP LOCKED`; Redis is not required.
- GitHub recursive tree responses that are truncated are retried through individual tree SHAs. If the fallback still reaches its traversal cap or a subtree is truncated, indexing is marked partial and deleted-file reconciliation is skipped.
- AST parsing is implemented for JavaScript/TypeScript via `@babel/parser`. Unsupported languages and syntax errors safely use the existing heuristic/line-window fallback. Other language parsers are not included.
- Import edges are source-derived but unresolved import specifiers are not guaranteed to map to actual files. Function-call graphs, inheritance graphs, and complete type-aware graph traversal are not implemented.
- The PR reviewer uses GitHub's diff API and never posts reviews or modifies PRs. Findings should be reviewed by a developer.
- Authentication uses Firebase-managed sessions in the browser and Firebase ID tokens as API bearer credentials. The backend verifies tokens with Firebase Admin and maps Firebase UIDs to internal DevMind UUIDs so existing repository ownership remains intact.
- Cross-encoder reranking requires a compatible external service. When unavailable, retrieval preserves RRF order.
- Do not claim production readiness until database migrations, live model providers, private GitHub access, end-to-end workflows, and performance have been tested in the target deployment.

See [architecture audit](docs/ARCHITECTURE.md), [API reference](docs/API.md), [deployment runbook](docs/DEPLOYMENT.md), and [release status](docs/RELEASE_STATUS.md).
