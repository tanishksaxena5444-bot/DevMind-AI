# API reference

All endpoints are prefixed with `/api`. Authenticated endpoints require `Authorization: Bearer <Firebase ID token>`. The token is issued by Firebase Authentication and verified by Firebase Admin SDK. `GET /api/auth/me` returns the authenticated DevMind account.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/auth/me` | Yes | Return the current authenticated user |
| GET | `/repositories` | Yes | List owned repositories and indexing metrics |
| POST | `/repositories/connect` | Yes | Connect GitHub repository and enqueue indexing |
| GET | `/repositories/:id/status` | Yes | Owner-scoped status, errors, file and chunk counts |
| GET | `/repositories/:id/files` | Yes | Indexed file inventory, including `isStale` for preserved revisions excluded from AI retrieval |
| GET | `/repositories/:id/source?path=...` | Yes | Preview a validated text file from the connected GitHub repository |
| GET | `/repositories/:id/jobs` | Yes | Recent indexing job history |
| POST | `/repositories/:id/reindex` | Yes | Queue forced full re-index |
| GET | `/indexing-jobs/:jobId` | Yes | Read owner-scoped job state and progress |
| POST | `/indexing-jobs/:jobId/cancel` | Yes | Cancel queued/running job; worker stops at next file boundary |
| POST | `/indexing-jobs/:jobId/retry` | Yes | Create a new job from failed/cancelled job parameters |
| DELETE | `/repositories/:id` | Yes | Delete owned repository and dependent data |
| GET | `/repositories/:id/architecture` | Yes | Source-derived import edges and nodes |
| POST | `/ai/ask` | Yes | Non-streaming repository-grounded answer |
| POST | `/ai/ask/stream` | Yes | SSE answer, source metadata and completion events |
| POST | `/ai/debug` | Yes | Retrieve relevant code for an error/stack trace and explain hypotheses |
| POST | `/ai/review-pr` | Yes | Read-only GitHub PR diff review |
| POST | `/ai/docs` | Yes | Generate repository-grounded documentation |
| GET | `/ai/models` | Yes | Provider configuration and current user preferences (no secrets) |
| PUT | `/ai/models/preferences` | Yes | Save preferred provider and fallback behavior |
| POST | `/ai/models/test` | Yes | Test configured Gemini/Ollama connectivity |
| GET | `/conversations` | Yes | List owned conversations and messages |
| DELETE | `/conversations/:id` | Yes | Delete owned conversation |
| POST | `/feedback` | Yes | Submit feedback for an owned assistant answer |
| POST | `/search` | Yes | Hybrid repository code search |
| GET | `/health` | No | API liveness |
| GET | `/ready` | No | Database readiness |

## Indexing job response

`GET /api/indexing-jobs/:jobId` returns `status`, `attempts`, `maxAttempts`, `progress` (`discovered`, `processed`, `failed`, `skipped`, `chunks`, `percent`), `error`, and lifecycle timestamps. Job visibility is restricted to its owner. Cancellation is cooperative: a running job completes or aborts the current GitHub/embedding operation, then stops at the next file boundary. Retrying creates a new job; historical job rows are retained.

## Source preview

`GET /api/repositories/:id/source?path=src/index.js` first verifies repository ownership, rejects absolute/traversal paths, fetches the file through the GitHub API, and returns text only. Binary files and files larger than 750 KB are not previewed.

## Evaluation CLI

Run `EVAL_REPOSITORY_ID=<uuid> npm run evaluate` from `server/`. The default 50-question dataset is in `evaluation/devmind-ai-50-questions.json`. It expects the matching DevMind AI repository revision to be indexed. The script compares baseline RRF with configured reranking and writes `evaluation/report.json`. Faithfulness and citation accuracy are manual review items.


## Answer citation audit

`POST /api/ai/ask` includes a `citationAudit` object. The SSE `/api/ai/ask/stream` endpoint includes the same object in its `done` event. Citation syntax is `[path/to/file.ext:L10-L20]`. The audit reports `status` (`verified`, `partially_verified`, `unverified`, or `missing`), counts, and per-citation results. `verified` means the path and full line range match a retrieved chunk supplied to the model; it does not establish semantic faithfulness. Audits are persisted on assistant messages and returned by `GET /api/conversations`.

To run generation plus citation-provenance evaluation over the 50-question dataset, set both `EVAL_REPOSITORY_ID` and `EVAL_USER_ID` and run `npm run evaluate:answers` from `server/`. This makes real embedding and model calls. The report omits generated answer text; semantic answer faithfulness still requires human review.
