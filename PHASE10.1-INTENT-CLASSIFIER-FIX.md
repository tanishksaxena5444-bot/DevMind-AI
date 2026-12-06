# Phase 10.1 — Intent Classifier Precision Fix

## Why this patch exists

The live Phase 10 Planora evaluation showed that the combined query-expansion + intent-ranking configuration regressed on unrelated backend questions. The root cause was an overly broad `backend_auth` detector: the word `backend` alone was treated as evidence of authentication intent.

Examples affected included frontend API-client configuration, global search, notifications, project CRUD, and Socket.IO questions.

## Changes

- `backend_auth` now requires backend/server/API context together with an authentication-specific signal, or an explicit phrase such as `authentication middleware`, `auth middleware`, `JWT verification`, or `verifyJWT`.
- Frontend route-guard intent now requires explicit frontend/React/client-side/browser context plus routing/protection language.
- Frontend authentication-state questions are classified separately from route-guard questions.
- Generic backend questions are left unclassified and receive no authentication-specific query expansion or ranking adjustment.
- Backend protected API routes are not classified as frontend route guards unless frontend context is present.
- Added regression tests for the five unrelated backend question types represented in the Planora evaluation.

No database schema, migrations, indexing format, infrastructure, or authentication implementation changed.

## Validation performed

- `node --test server/tests/query.test.js`: 14 passed, 0 failed.
- `node --check` passed for `src/services/search/query.js` and `src/services/search/retrieval.js`.

The full test suite and live Neon retrieval evaluation have not been run in this patch environment. Run them locally before treating the retrieval improvement as validated.

## Local verification

From the `server` directory:

```powershell
npm test

$env:EVAL_REPOSITORY_ID = "ceb16e65-59f0-4d91-b815-35b2c469abae"
$env:EVAL_USE_RERANKER = "false"
npm run evaluate
```

Review `evaluation/phase10-intent-report.json`. In particular, confirm PLAN-03 improves while PLAN-04, PLAN-05, PLAN-06, PLAN-07, PLAN-12, and PLAN-15 no longer receive unrelated backend-authentication ranking boosts.
