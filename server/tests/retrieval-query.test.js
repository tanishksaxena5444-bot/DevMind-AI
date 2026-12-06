const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeQuery, extractCodeHints, buildPathPatterns } = require('../src/services/search/query');

test('normalizes control characters and whitespace before retrieval', () => {
  assert.equal(normalizeQuery('  find\n\tlogin\u0000 handler  '), 'find login handler');
});

test('caps oversized retrieval queries', () => {
  assert.equal(normalizeQuery('x'.repeat(3000)).length, 2000);
});

test('extracts code identifiers, quoted symbols and file paths from natural questions', () => {
  const hints = extractCodeHints('Where is `createUser` used in src/controllers/auth.js and the UserService class?');
  assert.ok(hints.includes('createUser'));
  assert.ok(hints.includes('src/controllers/auth.js'));
  assert.ok(hints.includes('UserService'));
});

test('does not turn ordinary prose into symbol hints', () => {
  assert.deepEqual(extractCodeHints('how does authentication work in this application'), []);
});

test('builds escaped path patterns only for path-like hints', () => {
  assert.deepEqual(buildPathPatterns(['src/auth.js', 'createUser']), ['%src/auth.js%']);
});
