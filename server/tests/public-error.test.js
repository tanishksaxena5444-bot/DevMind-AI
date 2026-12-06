'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getPublicErrorMessage } = require('../src/lib/public-error');

test('hides internal server errors from streaming clients', () => {
  const error = Object.assign(new Error('database password leaked in internal error'), { status: 500 });
  assert.equal(getPublicErrorMessage(error, 'AI failed safely.'), 'AI failed safely.');
});

test('allows safe client errors to retain actionable messages', () => {
  const error = Object.assign(new Error('Repository not found.'), { status: 404 });
  assert.equal(getPublicErrorMessage(error), 'Repository not found.');
});

test('uses a fallback for invalid and unspecified status codes', () => {
  assert.equal(getPublicErrorMessage(new Error('secret detail'), 'Request failed safely.'), 'Request failed safely.');
  assert.equal(getPublicErrorMessage({ status: 700, message: 'secret detail' }, 'Request failed safely.'), 'Request failed safely.');
});
