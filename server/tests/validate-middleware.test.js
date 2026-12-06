'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const validate = require('../src/middleware/validate');

function responseRecorder() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('passes normalized, defaulted and stripped parsed values to controllers', () => {
  const schema = {
    safeParse(input) {
      return {
        success: true,
        data: {
          body: { question: input.body.question.trim(), history: [] },
          params: { id: input.params.id },
          query: { path: input.query.path.trim() },
        },
      };
    },
  };
  const req = Object.assign(Object.create({
    get query() { return { path: '  src/index.js  ', ignored: 'discard me' }; },
  }), {
    body: { question: '  explain indexing  ', unexpected: 'discard me' },
    params: { id: 'repository-id', extra: 'discard me' },
  });
  const res = responseRecorder();
  let continued = false;

  validate(schema)(req, res, () => { continued = true; });

  assert.equal(continued, true);
  assert.deepEqual(req.body, { question: 'explain indexing', history: [] });
  assert.deepEqual(req.params, { id: 'repository-id' });
  assert.deepEqual(req.query, { path: 'src/index.js' });
  assert.deepEqual(req.validated.body, req.body);
});

test('returns structured validation errors and does not continue', () => {
  const schema = {
    safeParse() {
      return { success: false, error: { issues: [{ path: ['body', 'name'], message: 'Required' }] } };
    },
  };
  const req = { body: { name: '' }, params: {}, query: {}, requestId: 'request-123' };
  const res = responseRecorder();
  let continued = false;

  validate(schema)(req, res, () => { continued = true; });

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.success, false);
  assert.equal(res.body.requestId, 'request-123');
  assert.deepEqual(res.body.errors, [{ path: 'body.name', message: 'Required' }]);
  assert.equal(continued, false);
});
