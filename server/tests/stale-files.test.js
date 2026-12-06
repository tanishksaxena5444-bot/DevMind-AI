const test = require('node:test');
const assert = require('node:assert/strict');
const { reconcileStaleFilePaths } = require('../src/services/indexing/stale-files');

test('preserves but marks the previous revision stale when a changed file fails refresh', () => {
  const rows = [{ file_path: 'src/auth.js', shas: ['old-sha'] }];
  const result = reconcileStaleFilePaths(rows, new Map([['src/auth.js', 'new-sha']]), new Set(['src/auth.js']), false, new Set());
  assert.deepEqual(result, { remove: [], markStale: ['src/auth.js'] });
});

test('does not mark a successfully refreshed file stale', () => {
  const rows = [{ file_path: 'src/auth.js', shas: ['old-sha'] }];
  const result = reconcileStaleFilePaths(rows, new Map([['src/auth.js', 'new-sha']]), new Set(['src/auth.js']), false, new Set(['src/auth.js']));
  assert.deepEqual(result, { remove: [], markStale: [] });
});

test('does not treat absence from a truncated tree as deletion', () => {
  const rows = [{ file_path: 'src/auth.js', shas: ['same-sha'] }];
  const result = reconcileStaleFilePaths(rows, new Map(), new Set(), true, new Set());
  assert.deepEqual(result, { remove: [], markStale: [] });
});

test('removes files deleted from a complete tree and files no longer eligible', () => {
  const rows = [
    { file_path: 'src/deleted.js', shas: ['old-sha'] },
    { file_path: 'assets/logo.svg', shas: ['svg-sha'] }
  ];
  const result = reconcileStaleFilePaths(rows, new Map(), new Set(['assets/logo.svg']), false, new Set());
  assert.deepEqual(result, { remove: ['src/deleted.js', 'assets/logo.svg'], markStale: [] });
});
