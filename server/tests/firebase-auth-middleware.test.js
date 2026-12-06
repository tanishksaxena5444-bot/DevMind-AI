'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createAuthMiddleware } = require('../src/middleware/auth');

function responseRecorder() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

function fakePoolForUser() {
  return {
    async query(sql, params) {
      if (/SELECT id, name, email FROM users WHERE firebase_uid/.test(sql)) return { rows: [] };
      if (/INSERT INTO users/.test(sql)) return { rows: [{ id: 'devmind-user-id', name: 'Test User', email: 'test@example.com' }] };
      throw new Error(`Unexpected SQL: ${sql} (${params})`);
    },
  };
}

test('rejects requests without a Firebase bearer token', async () => {
  const middleware = createAuthMiddleware({ getFirebaseAuth: () => { throw new Error('must not initialize'); }, pool: fakePoolForUser() });
  const res = responseRecorder();
  let continued = false;
  await middleware({ headers: {} }, res, () => { continued = true; });
  assert.equal(res.statusCode, 401);
  assert.equal(continued, false);
});

test('verifies Firebase ID token with revocation check and maps it to DevMind user', async () => {
  let verifyArgs;
  const middleware = createAuthMiddleware({
    getFirebaseAuth: () => ({ verifyIdToken: async (...args) => { verifyArgs = args; return { uid: 'firebase-uid', email: 'test@example.com', name: 'Test User', email_verified: true }; } }),
    pool: fakePoolForUser(),
  });
  const req = { headers: { authorization: 'Bearer firebase-id-token' } };
  const res = responseRecorder();
  let continued = false;
  await middleware(req, res, () => { continued = true; });
  assert.deepEqual(verifyArgs, ['firebase-id-token', true]);
  assert.equal(req.user.sub, 'devmind-user-id');
  assert.equal(req.user.uid, 'firebase-uid');
  assert.equal(req.user.emailVerified, true);
  assert.equal(continued, true);
});

test('rejects revoked or invalid Firebase ID tokens', async () => {
  const middleware = createAuthMiddleware({
    getFirebaseAuth: () => ({ verifyIdToken: async () => { const error = new Error('revoked'); error.code = 'auth/id-token-revoked'; throw error; } }),
    pool: fakePoolForUser(),
  });
  const res = responseRecorder();
  let continued = false;
  await middleware({ headers: { authorization: 'Bearer revoked-token' } }, res, () => { continued = true; });
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.success, false);
  assert.equal(continued, false);
});


test('blocks unverified Firebase email before creating or syncing a DevMind account', async () => {
  let databaseCalls = 0;
  const middleware = createAuthMiddleware({
    getFirebaseAuth: () => ({ verifyIdToken: async () => ({ uid: 'firebase-uid', email: 'test@example.com', email_verified: false }) }),
    pool: { query: async () => { databaseCalls += 1; throw new Error('database must not be reached'); } },
    requireVerifiedEmail: true,
  });
  const res = responseRecorder();
  let continued = false;
  await middleware({ headers: { authorization: 'Bearer valid-token' } }, res, () => { continued = true; });
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.code, 'EMAIL_NOT_VERIFIED');
  assert.match(res.body.message, /verify your email/i);
  assert.equal(databaseCalls, 0);
  assert.equal(continued, false);
});

test('allows unverified Firebase email only when the verification policy is explicitly disabled', async () => {
  const middleware = createAuthMiddleware({
    getFirebaseAuth: () => ({ verifyIdToken: async () => ({ uid: 'firebase-uid', email: 'test@example.com', name: 'Test User', email_verified: false }) }),
    pool: fakePoolForUser(),
    requireVerifiedEmail: false,
  });
  const req = { headers: { authorization: 'Bearer valid-token' } };
  const res = responseRecorder();
  let continued = false;
  await middleware(req, res, () => { continued = true; });
  assert.equal(res.statusCode, 200);
  assert.equal(req.user.emailVerified, false);
  assert.equal(continued, true);
});

test('rejects oversized bearer tokens before calling Firebase', async () => {
  let verificationCalls = 0;
  const middleware = createAuthMiddleware({
    getFirebaseAuth: () => ({ verifyIdToken: async () => { verificationCalls += 1; return {}; } }),
    pool: fakePoolForUser(),
  });
  const res = responseRecorder();
  await middleware({ headers: { authorization: `Bearer ${'a'.repeat(8193)}` } }, res, () => {});
  assert.equal(res.statusCode, 401);
  assert.equal(verificationCalls, 0);
});
