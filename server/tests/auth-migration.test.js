const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('auth token revocation migration is additive and safe for existing users', () => {
  const sql = fs.readFileSync(path.join(__dirname, '../drizzle/0010_auth_token_revocation.sql'), 'utf8');
  assert.match(sql, /ADD COLUMN IF NOT EXISTS token_version integer NOT NULL DEFAULT 0/i);
});
