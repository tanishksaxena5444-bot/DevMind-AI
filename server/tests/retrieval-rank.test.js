const test = require('node:test');
const assert = require('node:assert/strict');
const { reciprocalRankFusion, isRelevant, selectDiverseResults, selectCrossLayerResults, getCandidateLayer, lineOverlapRatio } = require('../src/services/search/rank');

test('RRF merges vector and keyword candidates without duplicating chunks', () => {
  const ranked = reciprocalRankFusion([{ id: 'a', similarity: .8 }, { id: 'b', similarity: .6 }], [{ id: 'b', score: 2 }, { id: 'c', score: 1 }], 3);
  assert.equal(ranked.length, 3);
  assert.equal(ranked[0].id, 'b');
  assert.equal(ranked[0].sources.length, 2);
  assert.equal(ranked[0].semanticRank, 2);
  assert.equal(ranked[0].keywordRank, 1);
});

test('RRF returns requested candidates in descending rank', () => {
  const ranked = reciprocalRankFusion([{ id: 'a' }, { id: 'b' }], [{ id: 'c' }], 2);
  assert.equal(ranked.length, 2);
  assert.ok(ranked[0].rrf >= ranked[1].rrf);
});

test('relevance gate accepts either vector similarity or RRF evidence', () => {
  assert.equal(isRelevant({ similarity: .3, rrf: 0 }), true);
  assert.equal(isRelevant({ similarity: .1, rrf: .03 }), true);
  assert.equal(isRelevant({ similarity: .1, rrf: .01 }), false);
});

test('line overlap ratio detects near-duplicate chunks', () => {
  assert.equal(lineOverlapRatio({ start_line: 1, end_line: 10 }, { start_line: 3, end_line: 8 }), 1);
  assert.equal(lineOverlapRatio({ start_line: 1, end_line: 5 }, { start_line: 8, end_line: 10 }), 0);
});

test('diversity selection prefers different files but fills from a concentrated file', () => {
  const rows = [
    { id: 'a1', file_path: 'a.js', start_line: 1, end_line: 10 },
    { id: 'a2', file_path: 'a.js', start_line: 20, end_line: 30 },
    { id: 'a3', file_path: 'a.js', start_line: 40, end_line: 50 },
    { id: 'a4', file_path: 'a.js', start_line: 60, end_line: 70 },
    { id: 'b1', file_path: 'b.js', start_line: 1, end_line: 10 },
  ];
  const selected = selectDiverseResults(rows, 4, { maxPerFile: 2 });
  assert.deepEqual(selected.map(row => row.id), ['a1', 'a2', 'b1', 'a3']);
});

test('diversity selection removes overlapping duplicate chunks', () => {
  const rows = [
    { id: 'a1', file_path: 'a.js', start_line: 1, end_line: 10 },
    { id: 'a2', file_path: 'a.js', start_line: 2, end_line: 9 },
    { id: 'b1', file_path: 'b.js', start_line: 1, end_line: 10 },
  ];
  const selected = selectDiverseResults(rows, 3);
  assert.deepEqual(selected.map(row => row.id), ['a1', 'b1']);
});


test('classifies Planora frontend and backend repository paths', () => {
  assert.equal(
    getCandidateLayer({ file_path: 'pm-frontend/src/context/AuthContext.jsx' }),
    'frontend'
  );
  assert.equal(
    getCandidateLayer({ file_path: 'project-camp-backend/src/middlewares/auth.middleware.js' }),
    'backend'
  );
});

test('cross-layer selection reserves frontend and backend evidence before filling remaining slots', () => {
  const rows = [
    { id: 'backend-strong', file_path: 'project-camp-backend/src/routes/auth.routes.js', start_line: 1, end_line: 8 },
    { id: 'backend-next', file_path: 'project-camp-backend/src/controllers/auth.controllers.js', start_line: 1, end_line: 8 },
    { id: 'frontend-auth', file_path: 'pm-frontend/src/context/AuthContext.jsx', start_line: 1, end_line: 8 },
    { id: 'frontend-firebase', file_path: 'pm-frontend/src/firebase.js', start_line: 1, end_line: 8 }
  ];

  const selected = selectCrossLayerResults(rows, 3);
  const layers = selected.map(getCandidateLayer);

  assert.ok(layers.includes('frontend'));
  assert.ok(layers.includes('backend'));
  assert.equal(selected.length, 3);
});

test('cross-layer selection falls back to normal diversity when only one layer is available', () => {
  const rows = [
    { id: 'front-1', file_path: 'pm-frontend/src/context/AuthContext.jsx', start_line: 1, end_line: 8 },
    { id: 'front-2', file_path: 'pm-frontend/src/firebase.js', start_line: 1, end_line: 8 }
  ];

  assert.deepEqual(
    selectCrossLayerResults(rows, 2).map(row => row.id),
    ['front-1', 'front-2']
  );
});
