const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

test('query-path index migration is registered and safe to reapply', () => {
  const migration = fs.readFileSync(path.join(root, 'drizzle', '0013_query_path_indexes.sql'), 'utf8');
  const registry = fs.readFileSync(path.join(root, 'src', 'db', 'migrate.js'), 'utf8');
  assert.match(registry, /0013_query_path_indexes\.sql/);
  assert.match(migration, /CREATE INDEX IF NOT EXISTS code_chunks_repo_file_line_idx/);
  assert.match(migration, /ON code_chunks\(repository_id, file_path, start_line\)/);
  assert.match(migration, /CREATE INDEX IF NOT EXISTS code_chunks_repo_active_symbol_lower_idx/);
  assert.match(migration, /lower\(symbol_name\)/);
  assert.match(migration, /WHERE is_stale = false AND symbol_name IS NOT NULL/);
});

test('repository list counts chunks in one owner-scoped aggregate', () => {
  const controller = fs.readFileSync(path.join(root, 'src', 'controllers', 'repositories.js'), 'utf8');
  const listHandler = controller.slice(controller.indexOf('async function list'), controller.indexOf('async function connect'));
  assert.match(listHandler, /COUNT\(\*\) AS chunks,COUNT\(c\.embedding\) AS embedded/);
  assert.match(listHandler, /owned\.owner_id=\$1/);
  assert.doesNotMatch(listHandler, /SELECT COUNT\(\*\)::int FROM code_chunks/);
});
