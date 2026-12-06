const test = require('node:test');
const assert = require('node:assert/strict');
const { redactSecrets } = require('../src/services/security/redaction');

test('redacts common provider tokens and secret assignments from retrieved source', () => {
  const source = `const token = 'ghp_abcdefghijklmnopqrstuvwxyz123456';\nAPI_KEY=supersecretvalue123456`;
  const redacted = redactSecrets(source);
  assert.doesNotMatch(redacted, /ghp_abcdefghijklmnopqrstuvwxyz123456/);
  assert.doesNotMatch(redacted, /supersecretvalue123456/);
  assert.equal((redacted.match(/\[REDACTED_SECRET\]/g) || []).length, 2);
});

test('does not change ordinary source text', () => {
  const source = 'export function add(a, b) { return a + b; }';
  assert.equal(redactSecrets(source), source);
});
