'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { syncFirebaseUser, FirebaseIdentityConflictError } = require('../src/services/auth/firebase-user');

function mockPool(handlers) {
  const calls = [];
  return {
    calls,
    async query(sql, params) {
      calls.push({ sql, params });
      const handler = handlers.find(item => item.match.test(sql));
      if (!handler) throw new Error(`Unexpected SQL: ${sql}`);
      return handler.run(params, calls);
    },
  };
}

test('creates a DevMind user for a new Firebase identity', async () => {
  const pool = mockPool([
    { match: /SELECT id, name, email FROM users WHERE firebase_uid/, run: async () => ({ rows: [] }) },
    { match: /INSERT INTO users/, run: async params => ({ rows: [{ id: 'internal-uuid', name: params[0], email: params[1] }] }) },
  ]);
  const user = await syncFirebaseUser(pool, { uid: 'firebase-uid', email: 'DEV@example.com', name: 'Dev User' });
  assert.deepEqual(user, { id: 'internal-uuid', name: 'Dev User', email: 'dev@example.com' });
  assert.match(pool.calls[1].sql, /password_hash, firebase_uid/);
});

test('updates the existing internal user for a known Firebase UID', async () => {
  const pool = mockPool([
    { match: /SELECT id, name, email FROM users WHERE firebase_uid/, run: async () => ({ rows: [{ id: 'internal-uuid' }] }) },
    { match: /UPDATE users SET name = \$2, email = \$3/, run: async params => ({ rows: [{ id: params[0], name: params[1], email: params[2] }] }) },
  ]);
  const user = await syncFirebaseUser(pool, { uid: 'firebase-uid', email: 'new@example.com', name: 'Updated Name' });
  assert.equal(user.id, 'internal-uuid');
  assert.equal(user.email, 'new@example.com');
});

test('links a legacy account only when Firebase confirms the email is verified', async () => {
  const pool = mockPool([
    { match: /SELECT id, name, email FROM users WHERE firebase_uid/, run: async () => ({ rows: [] }) },
    { match: /INSERT INTO users/, run: async () => { const error = new Error('duplicate email'); error.code = '23505'; throw error; } },
    { match: /UPDATE users SET firebase_uid/, run: async params => ({ rows: [{ id: 'legacy-uuid', name: params[1], email: params[2] }] }) },
  ]);
  const user = await syncFirebaseUser(pool, { uid: 'firebase-uid', email: 'legacy@example.com', name: 'Legacy', email_verified: true });
  assert.equal(user.id, 'legacy-uuid');
});

test('rejects an unverified Firebase identity that collides with a legacy email', async () => {
  const pool = mockPool([
    { match: /SELECT id, name, email FROM users WHERE firebase_uid/, run: async () => ({ rows: [] }) },
    { match: /INSERT INTO users/, run: async () => { const error = new Error('duplicate email'); error.code = '23505'; throw error; } },
    { match: /SELECT id, name, email FROM users WHERE firebase_uid/, run: async () => ({ rows: [] }) },
  ]);
  await assert.rejects(
    syncFirebaseUser(pool, { uid: 'firebase-uid', email: 'legacy@example.com', email_verified: false }),
    FirebaseIdentityConflictError,
  );
  assert.equal(pool.calls.some(call => /UPDATE users SET firebase_uid/.test(call.sql)), false);
});

test('rejects Firebase identities without a verified email claim value', async () => {
  await assert.rejects(
    syncFirebaseUser({ query: async () => { throw new Error('should not query'); } }, { uid: 'firebase-uid' }),
    FirebaseIdentityConflictError,
  );
});

test('does not write to PostgreSQL when a known Firebase identity is unchanged', async () => {
  const pool = mockPool([
    { match: /SELECT id, name, email FROM users WHERE firebase_uid/, run: async () => ({ rows: [{ id: 'internal-uuid', name: 'Dev User', email: 'dev@example.com' }] }) },
  ]);
  const user = await syncFirebaseUser(pool, { uid: 'firebase-uid', email: 'dev@example.com', name: 'Dev User' });
  assert.equal(user.id, 'internal-uuid');
  assert.equal(pool.calls.length, 1);
});
