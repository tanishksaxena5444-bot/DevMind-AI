# Phase 9 implementation notes

## Added
- Repository-derived exact-path and exact-symbol smoke evaluation (`npm run evaluate:smoke`).
- Repository inventory and semantic evaluation template generation (`npm run evaluate:prepare`).
- Dataset validation against the selected repository's actual non-stale indexed file paths.
- Retrieval metrics: Hit Rate@K, Recall@K, Precision@K, MRR, nDCG@K, mean latency, p50, and p95.
- Reranker comparison only when a reranker endpoint is configured.
- Planora-oriented Phase 9 evaluation instructions and safety notes.

## Hardened
- The previous bundled `devmind-ai-50-questions.json` is not silently used as the default dataset for Planora. Retrieval and answer evaluation now default to `evaluation/repository-evaluation.json`.
- Retrieval and answer evaluators reject datasets whose expected file labels do not exist in the selected repository.
- Answer evaluation requires a ready repository and verifies repository ownership using `EVAL_USER_ID`.
- Evaluation artifacts are git-ignored to avoid accidentally committing repository inventories or reports.

## Validation performed in the build environment
- JavaScript syntax checks passed for all changed evaluation scripts and service files.
- 25 focused tests passed across evaluation metrics, dataset validation, retrieval query/ranking, and citation provenance.
- Full server test suite was not run: dependency installation did not complete within the available build window. No claim is made that the full suite passed.

## Not performed
- No live evaluation was run against the user's Neon database or Ollama instance from this build environment. The smoke evaluation must be run locally with the user's existing `server/.env` and Planora repository ID.
- No database migrations, schema changes, or indexing pipeline changes were made.
