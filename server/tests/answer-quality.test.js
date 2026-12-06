const test = require('node:test');
const assert = require('node:assert/strict');
const { auditCitations } = require('../src/services/ai/answer-quality');

const sources = [
  { filePath: 'server/src/controllers/auth.js', startLine: 10, endLine: 25 },
  { filePath: 'server/src/middleware/auth.js', startLine: 4, endLine: 18 }
];

test('verifies citations whose path and complete line range are in retrieved evidence', () => {
  const audit = auditCitations('Firebase ID-token validation is handled here [server/src/middleware/auth.js:L5-L12].', sources);
  assert.equal(audit.status, 'verified');
  assert.equal(audit.verifiedCount, 1);
  assert.equal(audit.invalidCount, 0);
});

test('flags citations to files that were not supplied to the model', () => {
  const audit = auditCitations('See [server/src/controllers/users.js:L5-L12].', sources);
  assert.equal(audit.status, 'unverified');
  assert.equal(audit.citations[0].status, 'unsupported_path');
});

test('flags line ranges outside the retrieved chunk even when the file is valid', () => {
  const audit = auditCitations('See [server/src/controllers/auth.js:L1-L12].', sources);
  assert.equal(audit.status, 'unverified');
  assert.equal(audit.citations[0].status, 'outside_retrieved_evidence');
});

test('reports mixed valid and invalid citations without hiding either', () => {
  const audit = auditCitations('Valid [server/src/controllers/auth.js:L12-L20], invalid [server/src/nope.js:L1-L2].', sources);
  assert.equal(audit.status, 'partially_verified');
  assert.equal(audit.verifiedCount, 1);
  assert.equal(audit.invalidCount, 1);
});

test('reports missing citations separately from invalid citations', () => {
  const audit = auditCitations('The middleware checks the token.', sources);
  assert.equal(audit.status, 'missing');
  assert.equal(audit.citationCount, 0);
});

test('rejects reversed citation ranges', () => {
  const audit = auditCitations('[server/src/controllers/auth.js:L20-L10]', sources);
  assert.equal(audit.citations[0].status, 'invalid_range');
});
