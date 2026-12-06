
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  scoreRetrieval,
  summarizeEvaluation,
  validateDataset
} = require('../src/services/search/evaluation');

test('retrieval evaluation computes recall, precision, reciprocal rank, hit rate and nDCG', () => {
  const result = scoreRetrieval(['a.js', 'b.js'], ['x.js', 'b.js', 'a.js'], 3);

  assert.equal(result.recallAtK, 1);
  assert.equal(result.precisionAtK, 2 / 3);
  assert.equal(result.precisionAtReturned, 2 / 3);
  assert.equal(result.reciprocalRank, 0.5);
  assert.equal(result.hitAtK, 1);
  assert.ok(result.ndcgAtK > 0 && result.ndcgAtK < 1);
});

test('retrieval evaluation reports zero for misses and null when no labels exist', () => {
  assert.deepEqual(scoreRetrieval(['a.js'], ['b.js'], 5), {
    recallAtK: 0,
    precisionAtK: 0,
    precisionAtReturned: 0,
    reciprocalRank: 0,
    hitAtK: 0,
    ndcgAtK: 0
  });

  assert.deepEqual(scoreRetrieval([], ['b.js'], 5), {
    recallAtK: null,
    precisionAtK: null,
    precisionAtReturned: null,
    reciprocalRank: null,
    hitAtK: null,
    ndcgAtK: null
  });
});

test('summary reports retrieval quality and latency percentiles', () => {
  const summary = summarizeEvaluation([
    {
      recallAtK: 1,
      precisionAtK: 0.5,
      precisionAtReturned: 1,
      reciprocalRank: 1,
      hitAtK: 1,
      ndcgAtK: 1,
      latencyMs: 10
    },
    {
      recallAtK: 0,
      precisionAtK: 0,
      precisionAtReturned: 0,
      reciprocalRank: 0,
      hitAtK: 0,
      ndcgAtK: 0,
      latencyMs: 30
    }
  ]);

  assert.equal(summary.recallAtK, 0.5);
  assert.equal(summary.precisionAtK, 0.25);
  assert.equal(summary.precisionAtReturned, 0.5);
  assert.equal(summary.hitRateAtK, 0.5);
  assert.equal(summary.meanRetrievalLatencyMs, 20);
  assert.equal(summary.p50RetrievalLatencyMs, 10);
  assert.equal(summary.p95RetrievalLatencyMs, 30);
  assert.equal(summary.answerFaithfulness.status, 'manual_review_required');
  assert.equal(summary.citationAccuracy.status, 'manual_review_required');
});

test('precision@K uses the requested cutoff when fewer than K files are returned', () => {
  const result = scoreRetrieval(['a.js'], ['a.js'], 5);

  assert.equal(result.precisionAtK, 0.2);
  assert.equal(result.precisionAtReturned, 1);
});

test('precisionAtReturned uses the actual number of unique returned files', () => {
  assert.equal(
    scoreRetrieval(['a.js'], ['a.js'], 5).precisionAtReturned,
    1
  );

  assert.equal(
    scoreRetrieval(['a.js'], [], 5).precisionAtReturned,
    0
  );

  assert.equal(
    scoreRetrieval(['a.js'], ['a.js', 'a.js'], 5).precisionAtReturned,
    1
  );
});

test('file-level metrics count duplicate chunks from one file only once', () => {
  const result = scoreRetrieval(
    ['a.js', 'b.js'],
    ['a.js', 'a.js', 'b.js'],
    2
  );

  assert.equal(result.precisionAtK, 1);
  assert.equal(result.precisionAtReturned, 1);
});

test('dataset validation rejects labels not present in the selected repository', () => {
  const result = validateDataset([
    {
      id: 'Q1',
      question: 'Where is auth handled?',
      relevantFiles: ['src/auth.js', 'src/missing.js']
    }
  ], ['src/auth.js']);

  assert.equal(result.valid, false);
  assert.match(result.errors[0], /src\/missing.js/);
});

test('dataset validation accepts repository-grounded labels and enforces minimum question count', () => {
  const dataset = [
    {
      id: 'Q1',
      question: 'Where is auth handled?',
      relevantFiles: ['src/auth.js']
    },
    {
      id: 'Q2',
      question: 'Where is the API started?',
      relevantFiles: ['src/server.js']
    }
  ];

  assert.equal(
    validateDataset(dataset, ['src/auth.js', 'src/server.js'], {
      minimumQuestions: 2
    }).valid,
    true
  );

  assert.match(
    validateDataset(dataset.slice(0, 1), ['src/auth.js'], {
      minimumQuestions: 2
    }).errors[0],
    /at least 2/
  );
});
