# Phase 8.1 — Search Diagnostics Correction

This update corrects the Phase 8 read-only database diagnostics so that its EXPLAIN plans mirror the production hybrid keyword retrieval strategy.

## Changes

- Replaced the obsolete `tablename` / `indexname` references with PostgreSQL's `relname` / `indexrelname` aliases.
- Added repository indexing metadata: indexed/total files, failed/skipped files, indexing error, duration, and last indexed timestamp.
- Added the latest indexing-job progress JSON so a completed queue job can be distinguished from a fully indexed repository.
- Changed the keyword EXPLAIN from one combined `OR` predicate to the production `UNION ALL` branches (full-text, normalized symbol, and path), followed by deduplication/ranking.
- Added isolated EXPLAIN plans for the full-text and symbol branches to make index selection diagnosable.
- Added safe metadata for idle-in-transaction sessions (PID, application name, transaction age, idle age, and wait event). No SQL text or client address is collected.
- Kept diagnostics read-only: `EXPLAIN` only, no `ANALYZE`, DDL, DML, VACUUM, or migrations.

## Interpretation notes

- A sequential scan on a repository with only a few hundred chunks can be cheaper than HNSW/GIN index access. Do not force indexes based on this small dataset.
- The path branch uses a leading-wildcard `ILIKE` pattern; a regular B-tree index is not expected to accelerate that predicate. Do not add a trigram extension/index without a separate decision and measured need.
- `indexing_jobs.status = completed` means the worker finished the job. `repositories.indexing_status = partially_completed` is expected when indexing reports failed files or a truncated GitHub tree; inspect `latest_progress` and repository counters.
- `pg_stat_statements` remains optional. If unavailable, the report can still show estimated plans but not historical query latency.
