const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('ships at least 50 repository-grounded evaluation prompts with expected file labels', () => {
  const dataset = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'evaluation', 'devmind-ai-50-questions.json'), 'utf8'));
  assert.ok(dataset.length >= 50);
  assert.ok(dataset.every(item => item.question && item.relevantFiles?.length));
  assert.equal(new Set(dataset.map(item => item.id)).size, dataset.length);
});
