
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  resolveImportTarget,
  buildRelatedFileMap,
  mergeCandidates,
  prioritizeDirectCandidates
} = require('../src/services/search/relationships');

test('resolves relative JavaScript imports using indexed repository paths', () => {
  const paths = new Set([
    'src/db/index.js',
    'src/utils.js',
    'src/routes/auth.ts'
  ]);

  assert.equal(
    resolveImportTarget('src/controllers/auth.js', '../db', paths),
    'src/db/index.js'
  );

  assert.equal(
    resolveImportTarget('src/controllers/auth.js', '../utils.js', paths),
    'src/utils.js'
  );

  assert.equal(
    resolveImportTarget('src/controllers/auth.js', 'express', paths),
    null
  );
});

test('resolves Python dotted imports only when the module is indexed', () => {
  const paths = new Set([
    'app/auth.py',
    'app/services/__init__.py'
  ]);

  assert.equal(
    resolveImportTarget('app/main.py', 'app.auth', paths),
    'app/auth.py'
  );

  assert.equal(
    resolveImportTarget('app/main.py', 'app.services', paths),
    'app/services/__init__.py'
  );
});

test('builds bounded, deduplicated direct dependency maps', () => {
  const paths = new Set([
    'src/a.js',
    'src/b.js',
    'src/c.js'
  ]);

  const edges = [
    { source_file: 'src/a.js', target_specifier: './b' },
    { source_file: 'src/a.js', target_specifier: './b.js' },
    { source_file: 'src/a.js', target_specifier: './c' },
    { source_file: 'src/a.js', target_specifier: 'external-package' }
  ];

  const result = buildRelatedFileMap(
    ['src/a.js'],
    edges,
    paths,
    4
  );

  assert.deepEqual(
    result.get('src/a.js'),
    ['src/b.js', 'src/c.js']
  );
});

test('merges related chunks without replacing direct retrieval results', () => {
  const primary = [
    {
      id: 'direct',
      file_path: 'src/a.js',
      rrf: 0.03,
      content: 'direct'
    }
  ];

  const related = [
    {
      id: 'related',
      file_path: 'src/b.js',
      content: 'related',
      start_line: 1,
      end_line: 4
    }
  ];

  const map = new Map([
    ['src/a.js', ['src/b.js']]
  ]);

  const merged = mergeCandidates(primary, related, map);

  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 'direct');
  assert.equal(merged[0].retrievalOrigin, 'direct');
  assert.equal(merged[1].relatedFrom, 'src/a.js');
  assert.equal(merged[1].retrievalOrigin, 'relationship');
  assert.equal(merged[1].sources[0], 'relationship');
});

test('keeps directly retrieved chunks ahead of relationship chunks after reranking', () => {
  const reranked = [
    {
      id: 'related',
      rerankScore: 0.99,
      retrievalOrigin: 'relationship',
      sources: ['relationship']
    },
    {
      id: 'direct',
      rerankScore: 0.60,
      retrievalOrigin: 'direct',
      sources: ['semantic', 'keyword']
    }
  ];

  const result = prioritizeDirectCandidates(reranked);

  assert.deepEqual(
    result.map(row => row.id),
    ['direct', 'related']
  );
});

test('preserves reranker order within direct and related groups', () => {
  const reranked = [
    { id: 'related-1', retrievalOrigin: 'relationship' },
    { id: 'direct-1', retrievalOrigin: 'direct' },
    { id: 'direct-2', retrievalOrigin: 'direct' },
    { id: 'related-2', retrievalOrigin: 'relationship' }
  ];

  const result = prioritizeDirectCandidates(reranked);

  assert.deepEqual(
    result.map(row => row.id),
    ['direct-1', 'direct-2', 'related-1', 'related-2']
  );
});
