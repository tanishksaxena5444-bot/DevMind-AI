'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('Firebase auth migration preserves internal user IDs and adds UID mapping', () => {
  const sql = fs.readFileSync(path.join(__dirname, '../drizzle/0012_firebase_auth.sql'), 'utf8');
  assert.match(sql, /ALTER COLUMN password_hash DROP NOT NULL/i);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS firebase_uid varchar\(128\)/i);
  assert.match(sql, /UNIQUE INDEX IF NOT EXISTS users_firebase_uid_unique/i);
  assert.doesNotMatch(sql, /DROP TABLE|DELETE FROM users/i);
  const runner = fs.readFileSync(path.join(__dirname, '../src/db/migrate.js'), 'utf8');
  assert.match(runner, /'0012_firebase_auth\.sql'/);
});
