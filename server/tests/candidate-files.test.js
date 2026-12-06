const test = require('node:test');
const assert = require('node:assert/strict');
const { selectIndexableFiles } = require('../src/services/indexing/candidate-files');

test('indexes every supported file beyond the former 250-file cap', () => {
  const tree = Array.from({ length: 375 }, (_, index) => ({
    type: 'blob', path: `lib/file-${String(index).padStart(3, '0')}.js`, size: 100, sha: `sha-${index}`
  }));
  const selected = selectIndexableFiles(tree);
  assert.equal(selected.length, 375);
  assert.equal(selected.at(-1).path, 'lib/file-374.js');
});

test('filters non-source files and prioritizes project entry points', () => {
  const selected = selectIndexableFiles([
    { type: 'blob', path: 'docs/guide.md', size: 10 },
    { type: 'blob', path: 'src/main.js', size: 10 },
    { type: 'blob', path: 'node_modules/pkg/index.js', size: 10 },
    { type: 'tree', path: 'src', size: 0 },
    { type: 'blob', path: 'assets/logo.png', size: 10 }
  ]);
  assert.deepEqual(selected.map(file => file.path), ['src/main.js', 'docs/guide.md']);
});
