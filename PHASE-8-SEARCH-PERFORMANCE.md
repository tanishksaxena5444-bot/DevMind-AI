# Phase 8 — Search Performance Optimization

## Changes

- Reworked keyword retrieval in `server/src/services/search/retrieval.js` into independent full-text, symbol, and path candidate branches combined with `UNION ALL` and deduplicated by chunk ID. This removes the broad `OR` predicate that made it harder for PostgreSQL to plan each indexed match path independently.
- Kept the existing reciprocal-rank fusion, relevance gate, relationship expansion, reranking, and diversity selection unchanged.
- Added `repositoryStatus` and `treeTruncated` to the indexing result and persisted them in the completed indexing job's progress JSON, alongside discovered/processed/failed/skipped/chunk counts.

## Interpretation of the Phase 7 Neon diagnostics

- The vector query's sequential scan on a 390-chunk repository is not, by itself, evidence of a missing or broken HNSW index. PostgreSQL can rationally prefer a sequential scan for a small relation, especially with a repository filter. The HNSW index remains available; this phase does not force index scans or change planner settings.
- The keyword query previously combined full-text, symbol, and path matching in one `OR` predicate. The new query separates those access paths. Whether PostgreSQL chooses the GIN and expression indexes must be confirmed with `EXPLAIN` on the user's Neon database after this code is deployed locally.
- `indexing_jobs.status = completed` means the worker finished its run. `repositories.indexing_status = partially_completed` is the content outcome when file failures occurred or GitHub returned a truncated tree. These states are not contradictory. Job progress now records the repository outcome and truncation flag explicitly.
- No schema migration was added. Existing indexes and the hybrid retrieval pipeline are preserved.

## Verification performed in the package environment

- `node --check` passed for the three modified JavaScript files.
- `npm test`: 86 tests total, 84 passed, 0 failed, 2 skipped because `@babel/parser` was not installed in this offline package environment.

## Required live verification

This package was not connected to the user's Neon database, GitHub repository, Gemini, or Ollama. No live query latency or recall improvement is claimed. After replacing the local backend with this package:

1. Run `npm test` from `server`.
2. Run the existing DB diagnostics against Project 1 / DevMind AI and compare the `keyword_full_text_and_symbol_path` plan.
3. Test a few codebase queries against the indexed Planora repository and inspect the returned citations.
4. Re-run diagnostics after indexing larger repositories; the planner may continue to choose sequential scans for small repositories, which is acceptable when measured cost is low.

Do not run migrations for this phase; there is no new migration.
