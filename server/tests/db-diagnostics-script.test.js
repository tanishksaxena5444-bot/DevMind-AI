const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

test('database diagnostics are read-only and cover the main query paths', () => {
  const script = fs.readFileSync(path.join(root, 'scripts', 'diagnose-db.js'), 'utf8');
  assert.match(script, /EXPLAIN \(FORMAT JSON, COSTS TRUE, VERBOSE TRUE\)/);
  assert.doesNotMatch(script, /EXPLAIN\s*\(\s*ANALYZE/i);
  assert.match(script, /semantic_vector_top_k/);
assert.match(script, /keyword_hybrid_union_all/);
assert.match(script, /keyword_full_text_branch/);
assert.match(script, /keyword_symbol_branch/);
  assert.match(script, /related_file_expansion/);
  assert.match(script, /relationship_lookup/);
  assert.match(script, /indexing_job_claim/);
  assert.match(script, /pg_stat_user_tables/);
  assert.match(script, /pg_stat_user_indexes/);
  assert.match(script, /pg_stat_activity/);
  assert.match(script, /pg_stat_statements/);
  assert.match(script, /DB_DIAGNOSTICS_REPOSITORY_ID/);
});

test('database diagnostics npm command is registered', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts['diagnose:db'], 'node scripts/diagnose-db.js');
});
