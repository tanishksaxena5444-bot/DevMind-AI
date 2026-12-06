# Phase 9 — RAG Retrieval Quality and Functional Evaluation

## Scope

Phase 9 adds repository-specific evaluation tooling without changing the indexing pipeline, database schema, API routes, or runtime architecture. It evaluates the currently selected indexed repository and keeps answer faithfulness explicitly separate from citation provenance.

The evaluation is split into three layers:

1. **Repository-derived smoke evaluation** — creates exact-path and exact-symbol queries from the actual indexed repository. This can run immediately after indexing and checks that path/symbol retrieval returns the expected file.
2. **Manually labelled semantic evaluation** — uses natural-language questions with expected file paths. This is the meaningful measure of semantic retrieval quality; labels must be reviewed by a person who knows the repository.
3. **Answer and citation review** — optionally generates answers and checks that cited paths/line ranges came from the retrieved evidence. This provenance check does not prove that the answer is semantically correct.

## Prerequisites

- Run commands from the `server` directory.
- API and worker do not need to be running for evaluation scripts.
- `server/.env` must contain the same working `DATABASE_URL` and Ollama embedding configuration used by DevMind AI.
- Set `EVAL_REPOSITORY_ID` to the Planora repository UUID.
- The repository must have `indexing_status = ready`.
- Ollama and the configured `nomic-embed-text` embedding model must be reachable because retrieval embeds each evaluation query.

PowerShell:

```powershell
$env:EVAL_REPOSITORY_ID = "ceb16e65-59f0-4d91-b815-35b2c469abae"
```

## Step 1 — Run the repository-derived smoke evaluation

```powershell
npm run evaluate:smoke
```

Optional settings:

```powershell
$env:EVAL_SMOKE_CASES = "10" # per case type; up to 50
$env:EVAL_K = "5"
npm run evaluate:smoke
```

The script samples real non-stale file paths and symbols from the selected repository. It runs exact-path and exact-symbol queries with relationship expansion disabled so the result measures the direct retrieval branches. It reports Hit Rate@K, Recall@K, Precision@K, MRR, nDCG@K, and latency. If `RERANKER_URL` is configured, it also runs the reranked comparison; otherwise it skips that comparison.

Output: `server/evaluation/repository-smoke-report.json`.

**Interpretation:** This is a deterministic lexical smoke test, not a substitute for natural-language semantic evaluation. A high score confirms path/symbol retrieval behavior, not overall answer quality.

## Step 2 — Create a Planora-specific semantic dataset template

```powershell
npm run evaluate:prepare
```

Output: `server/evaluation/repository-evaluation-template.json`.

The template contains the actual indexed file inventory and symbol inventory for the selected repository. Create `server/evaluation/repository-evaluation.json` as a JSON array of questions, for example:

```json
[
  {
    "id": "PLANORA-01",
    "question": "Where is the task creation API handled?",
    "relevantFiles": ["backend/src/controllers/taskController.js"]
  }
]
```

The example path above is illustrative only. Use exact paths from the generated template; do not copy it unless that exact path exists in your repository. Add at least 10 carefully labelled questions. Prefer a mix of architecture, API flow, database access, authentication, task lifecycle, and cross-file behavior. Each question should have every file genuinely needed to answer it in `relevantFiles`.

## Step 3 — Evaluate natural-language retrieval

```powershell
npm run evaluate -- evaluation/repository-evaluation.json
```

Optional settings:

```powershell
$env:EVAL_MIN_QUESTIONS = "10"
$env:EVAL_K = "5"
npm run evaluate -- evaluation/repository-evaluation.json
```

The evaluator verifies that every expected path exists in the selected repository before running. This prevents the old DevMind-AI-specific sample dataset from being accidentally scored against Planora. It compares base retrieval with reranking only when `RERANKER_URL` is configured.

Output: `server/evaluation/report.json`.

## Step 4 — Optional answer and citation provenance evaluation

This step calls the configured generation model for every question, so it can consume model quota and take longer. Run it only after reviewing the dataset.

```powershell
$env:EVAL_USER_ID = $auth.localId # Firebase UID from your existing sign-in response
npm run evaluate:answers -- evaluation/repository-evaluation.json
```

Output: `server/evaluation/answer-report.json`.

The citation audit checks whether each generated citation's path and line range were included in the evidence supplied to the model. It does **not** prove that the answer's claim is supported by that evidence. Manually inspect answer faithfulness and code correctness.

## Metrics

- **Hit Rate@K:** fraction of questions with at least one expected file in the top K.
- **Recall@K:** fraction of expected files found in the top K.
- **Precision@K:** fraction of unique retrieved files in the top K that are expected.
- **MRR:** reciprocal rank of the first expected file, averaged over questions.
- **nDCG@K:** ranking quality with higher credit for relevant files appearing earlier.
- **Latency:** mean, median (p50), and p95 query retrieval time.

## Safety and data handling

- All evaluation queries are read-only against the selected repository's indexed chunks.
- The scripts do not modify repository data, create migrations, or alter indexing jobs.
- Evaluation reports may contain questions, file paths, retrieved file paths, and scores. Review them before sharing publicly.
- Keep `.env`, Firebase tokens, GitHub tokens, and database credentials out of reports and source control.
- The bundled `devmind-ai-50-questions.json` describes the DevMind AI codebase. It is not the Planora dataset and must not be used to claim Planora retrieval quality.
