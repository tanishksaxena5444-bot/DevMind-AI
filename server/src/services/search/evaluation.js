
function scoreRetrieval(expectedFiles, retrievedFiles, k = 5) {
  const expected = new Set((expectedFiles || []).map(value => String(value)));
  const cutoff = Math.max(1, Math.floor(Number(k) || 5));
  const ranked = [...new Set((retrievedFiles || []).map(value => String(value)))].slice(0, cutoff);

  if (!expected.size) {
    return {
      recallAtK: null,
      precisionAtK: null,
      precisionAtReturned: null,
      reciprocalRank: null,
      hitAtK: null,
      ndcgAtK: null
    };
  }

  const relevant = ranked.filter(file => expected.has(file));
  const firstRelevant = ranked.findIndex(file => expected.has(file));

  const dcg = ranked.reduce(
    (sum, file, index) => sum + (expected.has(file) ? 1 / Math.log2(index + 2) : 0),
    0
  );

  const idealCount = Math.min(expected.size, cutoff);
  const idealDcg = Array.from(
    { length: idealCount },
    (_, index) => 1 / Math.log2(index + 2)
  ).reduce((sum, value) => sum + value, 0);

  return {
    recallAtK: relevant.length / expected.size,
    precisionAtK: relevant.length / cutoff,
    precisionAtReturned: ranked.length ? relevant.length / ranked.length : 0,
    reciprocalRank: firstRelevant >= 0 ? 1 / (firstRelevant + 1) : 0,
    hitAtK: relevant.length ? 1 : 0,
    ndcgAtK: idealDcg ? dcg / idealDcg : 0
  };
}

function summarizeEvaluation(rows) {
  const valid = rows.filter(row => row.recallAtK !== null);
  const average = (items, key) =>
    items.length
      ? items.reduce((sum, row) => sum + row[key], 0) / items.length
      : null;

  const latencies = rows
    .map(row => row.latencyMs)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);

  return {
    questionCount: rows.length,
    scoredQuestionCount: valid.length,
    recallAtK: average(valid, 'recallAtK'),
    precisionAtK: average(valid, 'precisionAtK'),
    precisionAtReturned: average(valid, 'precisionAtReturned'),
    meanReciprocalRank: average(valid, 'reciprocalRank'),
    hitRateAtK: average(valid, 'hitAtK'),
    ndcgAtK: average(valid, 'ndcgAtK'),
    meanRetrievalLatencyMs: latencies.length
      ? latencies.reduce((sum, value) => sum + value, 0) / latencies.length
      : null,
    p50RetrievalLatencyMs: percentile(latencies, 0.5),
    p95RetrievalLatencyMs: percentile(latencies, 0.95),
    answerFaithfulness: { status: 'manual_review_required', score: null },
    citationAccuracy: { status: 'manual_review_required', score: null }
  };
}

function percentile(sortedValues, quantile) {
  if (!sortedValues.length) return null;

  return sortedValues[
    Math.min(
      sortedValues.length - 1,
      Math.max(0, Math.ceil(sortedValues.length * quantile) - 1)
    )
  ];
}

function validateDataset(dataset, indexedPaths, { minimumQuestions = 1 } = {}) {
  const errors = [];
  const available = new Set(indexedPaths || []);

  if (!Array.isArray(dataset)) {
    return {
      valid: false,
      errors: ['Dataset must be a JSON array.'],
      questionCount: 0,
      labelCount: 0
    };
  }

  if (dataset.length < minimumQuestions) {
    errors.push(`Dataset needs at least ${minimumQuestions} questions; found ${dataset.length}.`);
  }

  const ids = new Set();
  let labelCount = 0;

  dataset.forEach((item, index) => {
    const prefix = `Question ${item?.id || index + 1}`;

    if (!item || typeof item.question !== 'string' || !item.question.trim()) {
      errors.push(`${prefix}: question is missing.`);
    }

    if (!Array.isArray(item?.relevantFiles) || !item.relevantFiles.length) {
      errors.push(`${prefix}: relevantFiles must contain at least one indexed file path.`);
      return;
    }

    if (item.id) {
      if (ids.has(item.id)) errors.push(`${prefix}: duplicate question id.`);
      ids.add(item.id);
    }

    for (const filePath of item.relevantFiles) {
      labelCount += 1;

      if (typeof filePath !== 'string' || !available.has(filePath)) {
        errors.push(`${prefix}: expected file path is not present in this repository: ${String(filePath)}.`);
      }
    }
  });

  return {
    valid: errors.length === 0,
    errors,
    questionCount: dataset.length,
    labelCount
  };
}

module.exports = { scoreRetrieval, summarizeEvaluation, validateDataset };
