# Phase 10 — Natural-Language Retrieval

## What changed

Phase 10 adds repository-agnostic intent signals to retrieval without changing the database schema or indexing format.

### 1. Query intent classification

`src/services/search/query.js` classifies a small set of intents:

- `frontend_route_guard`
- `frontend_auth_state`
- `backend_auth`

Explicit backend/middleware/JWT language takes precedence over generic authentication language. Unclassified questions retain their existing behavior.

### 2. Intent-aware query expansion

Frontend route questions expand with route guard concepts and filename hints such as `App.jsx` and `AuthContext.jsx`. Frontend auth-state questions expand with auth context and token lifecycle concepts. Explicit backend auth questions expand with middleware and JWT concepts.

Filename-only hints are now extracted, so a filename can contribute a path match even when the user did not provide its directory.

### 3. Intent-aware candidate ranking

After retrieval (and optional reranking), a small evidence-based score adjustment uses:

- file path,
- symbol name,
- source content,
- explicit frontend/backend intent.

The ranking does not blindly boost every authentication-related file. Backend files receive a small penalty for frontend-specific intents, and frontend files receive a small penalty for explicit backend-auth intents.

### 4. Evaluation ablation

`npm run evaluate` now compares four configurations on the existing repository-grounded evaluation dataset:

| Configuration | Query expansion | Intent ranking |
|---|---:|---:|
| A: baseline | Off | Off |
| B: query expansion only | On | Off |
| C: intent ranking only | Off | On |
| D: query expansion + intent ranking | On | On |

The report is written to `evaluation/phase10-intent-report.json`.

Relationships remain disabled in this Phase 10 comparison because Phase 9 found that relationship expansion did not improve the tested retrieval metrics and added latency.

## Run tests

From the `server` directory:

```powershell
node --test .\tests\*.test.js
```

The root-level `test-plan03.js` is a live database diagnostic and requires the server environment (including `DATABASE_URL`). Run the full project command `npm test` from your configured local environment as usual.

## Run the Phase 10 evaluation

Use the same indexed repository and evaluation dataset from Phase 9. In PowerShell:

```powershell
$env:EVAL_REPOSITORY_ID = "YOUR_REPOSITORY_UUID"
$env:EVAL_USE_RERANKER = "false"
npm run evaluate
```

Do not put database credentials or API keys into the command. The script reads them from the existing server environment.

Review these metrics in `evaluation/phase10-intent-report.json`:

- `recallAtK`
- `precisionAtK`
- `precisionAtReturned`
- `meanReciprocalRank`
- `hitRateAtK`
- `ndcgAtK`
- mean, p50, and p95 latency

Compare D against A to measure the combined Phase 10 change. Compare D against B to isolate the additional contribution from intent ranking after query expansion.

## Important limitation

Unit tests validate intent classification and ranking behavior with controlled candidates. They do not prove live semantic retrieval quality. The Phase 10 evaluation must be run against the user's current Neon-indexed repository before claiming a retrieval-quality improvement.


## Phase 10.1 classifier correction

The first Planora evaluation exposed an over-broad backend-auth intent detector. See `PHASE10.1-INTENT-CLASSIFIER-FIX.md` for the corrected intent boundaries and local verification steps. Backend-only wording no longer triggers backend-auth ranking; explicit authentication/JWT signals are required.
