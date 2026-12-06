const fs = require('node:fs');
const path = require('node:path');
const { pool } = require('../src/db');
const env = require('../src/config/env');
const { searchCode } = require('../src/services/search/retrieval');
const { scoreRetrieval, summarizeEvaluation } = require('../src/services/search/evaluation');

async function runCases(cases, repositoryId, k, useReranker) {
  const rows = [];
  for (const item of cases) {
    const started = process.hrtime.bigint();
    const hits = await searchCode(repositoryId, item.question, k, { useReranker, expandRelationships: false });
    const latencyMs = Number(process.hrtime.bigint() - started) / 1e6;
    rows.push({
      id: item.id,
      kind: item.kind,
      question: item.question,
      expectedFile: item.expectedFile,
      retrievedFiles: [...new Set(hits.map(hit => hit.file_path))],
      ...scoreRetrieval([item.expectedFile], hits.map(hit => hit.file_path), k),
      latencyMs
    });
    process.stdout.write(`Smoke ${item.id}: ${rows.at(-1).hitAtK ? 'hit' : 'miss'} (${latencyMs.toFixed(0)} ms)\n`);
  }
  return { summary: summarizeEvaluation(rows), results: rows };
}

async function main() {
  const repositoryId = process.env.EVAL_REPOSITORY_ID;
  if (!repositoryId) throw new Error('Set EVAL_REPOSITORY_ID to the UUID of the connected repository.');
  const maxCases = Math.max(1, Math.min(50, Number(process.env.EVAL_SMOKE_CASES) || 10));
  const k = Math.max(1, Math.min(20, Number(process.env.EVAL_K) || 5));

  const repository = await pool.query('SELECT id,name,indexing_status FROM repositories WHERE id=$1', [repositoryId]);
  if (!repository.rowCount) throw new Error('Repository not found. Check EVAL_REPOSITORY_ID.');
  if (repository.rows[0].indexing_status !== 'ready') throw new Error(`Repository is not ready (status: ${repository.rows[0].indexing_status}).`);

  const [fileResult, symbolResult] = await Promise.all([
    pool.query(`SELECT file_path FROM code_chunks
      WHERE repository_id=$1 AND is_stale=false GROUP BY file_path
      ORDER BY md5(file_path || $1::text) LIMIT $2`, [repositoryId, maxCases]),
    pool.query(`SELECT symbol_name,file_path FROM code_chunks
      WHERE repository_id=$1 AND is_stale=false AND symbol_name IS NOT NULL
      GROUP BY symbol_name,file_path
      ORDER BY md5(symbol_name || file_path || $1::text) LIMIT $2`, [repositoryId, maxCases])
  ]);

  const cases = [
    ...fileResult.rows.map((row, index) => ({
      id: `PATH-${String(index + 1).padStart(2, '0')}`,
      kind: 'exact_path',
      question: `Find the implementation in the file \`${row.file_path}\`.`,
      expectedFile: row.file_path
    })),
    ...symbolResult.rows.map((row, index) => ({
      id: `SYMBOL-${String(index + 1).padStart(2, '0')}`,
      kind: 'exact_symbol',
      question: `Find the definition and implementation of \`${row.symbol_name}\`.`,
      expectedFile: row.file_path
    }))
  ];
  if (!cases.length) throw new Error('No non-stale indexed files or symbols were found for this repository.');

  const baseline = await runCases(cases, repositoryId, k, false);
  const rerankerConfigured = Boolean(env.RERANKER_URL);
  const reranked = rerankerConfigured ? await runCases(cases, repositoryId, k, true) : null;
  const report = {
    generatedAt: new Date().toISOString(),
    repository: repository.rows[0].name,
    repositoryId,
    evaluationType: 'repository-derived lexical smoke test; this does not replace manually labelled semantic QA evaluation',
    questionCount: cases.length,
    k,
    rerankerConfigured,
    baseline,
    reranked,
    note: rerankerConfigured
      ? 'Compare baseline and reranked metrics. Reranking is only beneficial if quality improves without unacceptable latency.'
      : 'No RERANKER_URL is configured. Reranked comparison was skipped; baseline tests still cover exact path and symbol retrieval.'
  };
  const output = path.resolve(process.env.EVAL_SMOKE_OUTPUT || 'evaluation/repository-smoke-report.json');
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, JSON.stringify(report, null, 2));
  process.stdout.write(`\nSmoke report written to ${output}\n${JSON.stringify(baseline.summary, null, 2)}\n`);
}

main().catch(error => {
  process.stderr.write(`${error.stack || error.message}\n`);
  process.exitCode = 1;
}).finally(() => pool.end());
