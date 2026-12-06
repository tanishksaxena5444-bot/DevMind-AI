
const fs = require('node:fs');
const path = require('node:path');

const { searchCode } = require('../src/services/search/retrieval');
const {
  scoreRetrieval,
  summarizeEvaluation,
  validateDataset
} = require('../src/services/search/evaluation');

const { pool } = require('../src/db');
const env = require('../src/config/env');

async function evaluate(dataset, repositoryId, k, options) {
  const rows = [];

  for (const item of dataset) {
    const start = process.hrtime.bigint();

    const hits = await searchCode(
      repositoryId,
      item.question,
      k,
      options
    );

    const latencyMs =
      Number(process.hrtime.bigint() - start) / 1e6;

    const retrievedFiles = [
      ...new Set(hits.map(hit => hit.file_path))
    ];

    const metrics = scoreRetrieval(
      item.relevantFiles,
      retrievedFiles,
      k
    );

    rows.push({
      id: item.id || null,
      question: item.question,
      relevantFiles: item.relevantFiles,
      retrievedFiles,
      ...metrics,
      latencyMs
    });

    const result = rows[rows.length - 1];

    process.stdout.write(
      `Evaluated ${item.id || rows.length}: ` +
      `recall@${k}=${result.recallAtK?.toFixed(2) ?? 'n/a'}, ` +
      `precision@returned=${result.precisionAtReturned?.toFixed(2) ?? 'n/a'}\n`
    );
  }

  return {
    summary: summarizeEvaluation(rows),
    results: rows
  };
}

function delta(before, after) {
  return Number.isFinite(before) && Number.isFinite(after)
    ? after - before
    : null;
}

function buildComparison(before, after) {
  return {
    recallAtKDelta: delta(before.recallAtK, after.recallAtK),
    precisionAtKDelta: delta(before.precisionAtK, after.precisionAtK),
    precisionAtReturnedDelta: delta(
      before.precisionAtReturned,
      after.precisionAtReturned
    ),
    mrrDelta: delta(
      before.meanReciprocalRank,
      after.meanReciprocalRank
    ),
    hitRateAtKDelta: delta(
      before.hitRateAtK,
      after.hitRateAtK
    ),
    ndcgAtKDelta: delta(before.ndcgAtK, after.ndcgAtK),
    meanLatencyDeltaMs: delta(
      before.meanRetrievalLatencyMs,
      after.meanRetrievalLatencyMs
    ),
    p95LatencyDeltaMs: delta(
      before.p95RetrievalLatencyMs,
      after.p95RetrievalLatencyMs
    )
  };
}

async function main() {
  const datasetPath = path.resolve(
    process.argv[2] || 'evaluation/repository-evaluation.json'
  );

  const repositoryId = process.env.EVAL_REPOSITORY_ID;

  if (!repositoryId) {
    throw new Error(
      'Set EVAL_REPOSITORY_ID to the UUID of the connected repository before running the evaluation.'
    );
  }

  const k = Math.max(
    1,
    Math.min(20, Number(process.env.EVAL_K) || 5)
  );

  const minimumQuestions = Math.max(
    1,
    Number(process.env.EVAL_MIN_QUESTIONS) || 10
  );

  const useReranker =
    String(process.env.EVAL_USE_RERANKER || 'false').toLowerCase() === 'true';

  const dataset = JSON.parse(
    fs.readFileSync(datasetPath, 'utf8')
  );

  const repository = await pool.query(
    'SELECT id,name,indexing_status FROM repositories WHERE id=$1',
    [repositoryId]
  );

  if (!repository.rowCount) {
    throw new Error('Repository not found. Check EVAL_REPOSITORY_ID.');
  }

  if (repository.rows[0].indexing_status !== 'ready') {
    throw new Error(
      `Repository must be ready; current status is ${repository.rows[0].indexing_status}.`
    );
  }

  const paths = await pool.query(
    `SELECT DISTINCT file_path
     FROM code_chunks
     WHERE repository_id=$1 AND is_stale=false`,
    [repositoryId]
  );

  const validation = validateDataset(
    dataset,
    paths.rows.map(row => row.file_path),
    { minimumQuestions }
  );

  if (!validation.valid) {
    throw new Error(
      `Evaluation dataset is not valid for ${repository.rows[0].name}:\n- ${validation.errors.join('\n- ')}`
    );
  }

  const configurations = [
    {
      name: 'A: baseline',
      useQueryExpansion: false,
      useIntentRanking: false
    },
    {
      name: 'B: query expansion only',
      useQueryExpansion: true,
      useIntentRanking: false
    },
    {
      name: 'C: intent ranking only',
      useQueryExpansion: false,
      useIntentRanking: true
    },
    {
      name: 'D: query expansion + intent ranking',
      useQueryExpansion: true,
      useIntentRanking: true
    }
  ];

  const experiments = {};

  process.stdout.write(
    `\nEvaluating ${dataset.length} questions against ${repository.rows[0].name}\n`
  );

  process.stdout.write(
    `K=${k}, reranker=${useReranker}\n`
  );

  for (const config of configurations) {
    process.stdout.write(`\n=== ${config.name} ===\n`);

    experiments[config.name] = await evaluate(
      dataset,
      repositoryId,
      k,
      {
        useReranker,
        useQueryExpansion: config.useQueryExpansion,
        useIntentRanking: config.useIntentRanking,
        expandRelationships: false
      }
    );

    process.stdout.write(
      JSON.stringify(experiments[config.name].summary, null, 2) + '\n'
    );
  }

  const comparisons = {
    queryExpansionOnly: buildComparison(
      experiments['A: baseline'].summary,
      experiments['B: query expansion only'].summary
    ),
    intentRankingOnly: buildComparison(
      experiments['A: baseline'].summary,
      experiments['C: intent ranking only'].summary
    ),
    phase10Combined: buildComparison(
      experiments['A: baseline'].summary,
      experiments['D: query expansion + intent ranking'].summary
    ),
    combinedVsQueryExpansion: buildComparison(
      experiments['B: query expansion only'].summary,
      experiments['D: query expansion + intent ranking'].summary
    )
  };

  const report = {
    generatedAt: new Date().toISOString(),
    repository: repository.rows[0].name,
    repositoryId,
    dataset: path.basename(datasetPath),
    questionCount: dataset.length,
    labelCount: validation.labelCount,
    k,

    configuration: {
      rerankerEnabled: useReranker,
      rerankerConfigured: Boolean(env.RERANKER_URL),
      intentRankingSupported: true
    },

    experiments,
    comparisons,

    datasetValidation: {
      valid: true,
      questionCount: validation.questionCount,
      labelCount: validation.labelCount
    },

    manualReview: {
      answerFaithfulness:
        'Not automatically scored; review generated answers against source evidence.',

      citationAccuracy:
        'Retrieval evaluation does not generate answers. Use answer evaluation and manual review for semantic correctness and citation provenance.'
    }
  };

  const output = path.resolve(
    process.env.EVAL_OUTPUT ||
    'evaluation/phase10-intent-report.json'
  );

  fs.mkdirSync(path.dirname(output), { recursive: true });

  fs.writeFileSync(
    output,
    JSON.stringify(report, null, 2)
  );

  process.stdout.write(`\nReport written to ${output}\n`);

  process.stdout.write('\n=== EXPERIMENT COMPARISONS ===\n');
  process.stdout.write(
    JSON.stringify(comparisons, null, 2) + '\n'
  );
}

main()
  .catch(error => {
    process.stderr.write(`${error.stack || error.message}\n`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
