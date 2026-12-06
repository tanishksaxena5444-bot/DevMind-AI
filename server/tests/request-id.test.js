'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const requestId = require('../src/lib/request-id');

test('assigns a server-generated UUID and exposes it in the response header', () => {
  const req = { headers: { 'x-request-id': 'client-controlled-value' } };
  const headers = {};
  const res = { setHeader(name, value) { headers[name] = value; } };
  let continued = false;
  requestId(req, res, () => { continued = true; });
  assert.match(req.requestId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.equal(headers['X-Request-Id'], req.requestId);
  assert.notEqual(req.requestId, req.headers['x-request-id']);
  assert.equal(continued, true);
});

test('generates a fresh request ID for each request', () => {
  const makeRequest = () => {
    const req = { headers: {} };
    requestId(req, { setHeader() {} }, () => {});
    return req.requestId;
  };
  assert.notEqual(makeRequest(), makeRequest());
});
