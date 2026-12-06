# Deployment and local runbook

## Prerequisites

- Node.js 24.12.0 or newer
- Neon/PostgreSQL with pgvector enabled
- GitHub token with least-privilege repository read scope for private repositories
- Ollama with `nomic-embed-text`; `qwen2.5:3b` is the default local generator
- Gemini API key optional
- Optional compatible cross-encoder endpoint for reranking

## Local setup

1. Copy `server/.env.example` to `server/.env`; set `DATABASE_URL` and Firebase Admin credentials as described in [Firebase Auth setup](FIREBASE_AUTH_SETUP.md). Keep `DATABASE_SSL=true` for Neon.
2. In terminal 1: `cd server && npm install && npm run dev`.
3. In terminal 2: `cd server && npm run worker`.
4. In terminal 3: `cd client && cp .env.example .env && npm install && npm run dev`.
5. Open `http://localhost:5173`.

The API and worker apply additive migrations `0001` through `0013` on startup. Back up existing data before production migration. The worker claims durable PostgreSQL jobs using `FOR UPDATE SKIP LOCKED`; it does not require Redis. Do not deploy the API without at least one worker if repository indexing is required.

## Production process model

Deploy the API and worker as separate services using the same server build and environment. Scale workers horizontally only within PostgreSQL connection limits. Restrict comma-separated `CLIENT_ORIGIN` values to exact deployed frontend origins. Keep secrets in the hosting provider's secret manager, not in frontend variables or source control. Use TLS for PostgreSQL and HTTPS for the frontend/API.

Firebase Authentication issues and refreshes client ID tokens. The backend verifies their signature, audience, expiry, and revocation state through Firebase Admin. Keep Admin service-account credentials private and never expose them through frontend `VITE_*` variables.

## Health and recovery

- `GET /health` is API liveness.
- `GET /ready` verifies PostgreSQL connectivity and returns 503 if the database is unavailable.
- A worker restart requeues abandoned `running` jobs on startup.
- Transient failures retry up to four attempts with exponential delay capped at 15 minutes.
- Queued/running jobs can be cancelled; a running job stops at a file boundary.
- Failed/cancelled jobs can be manually retried; job history remains available.
- Truncated GitHub trees do not trigger deleted-file reconciliation. A subtree fallback is used for large recursive trees; incomplete traversal is marked partial.
- Back up Neon using provider-supported backups/PITR before schema changes.

## Required pre-production verification

1. Apply migrations to a staging database clone and inspect schema/indexes.
2. Test public and private GitHub repositories, rate limits, large/truncated trees, deleted/renamed files, binary files, and permission failures.
3. Run the 50-question evaluation against a known indexed revision and manually review faithfulness/citation accuracy.
4. Test Gemini and Ollama individually and with configured fallback.
5. Test cancellation/retry/recovery by terminating the worker during indexing.
6. Run the full frontend build, browser E2E workflows, API integration tests, and load tests locally or in staging.
7. Validate backup restoration and production logs/alerts.

A successful local unit suite is not evidence that live services or deployment are production-ready.
