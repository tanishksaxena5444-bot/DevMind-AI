const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('citation audit migration adds a non-null JSONB field with a safe legacy default', () => {
  const sql = fs.readFileSync(path.join(__dirname, '../drizzle/0011_message_citation_audit.sql'), 'utf8');
  assert.match(sql, /ADD COLUMN IF NOT EXISTS citation_audit JSONB NOT NULL/i);
  assert.match(sql, /DEFAULT '\{"status":"missing"/i);
});

test('migration runner applies citation audit after auth token revocation', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/db/migrate.js'), 'utf8');
  assert.match(source, /'0010_auth_token_revocation\.sql',[\s\S]*'0011_message_citation_audit\.sql'/);
});
