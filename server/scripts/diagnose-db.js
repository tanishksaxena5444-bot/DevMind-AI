// Read-only PostgreSQL diagnostics for a selected, already-indexed DevMind repository.
// This script intentionally avoids EXPLAIN ANALYZE, writes, VACUUM, and DDL.
const fs = require('node:fs');
const path = require('node:path');
const { pool } = require('../src/db');

const repositoryId = process.env.DB_DIAGNOSTICS_REPOSITORY_ID || process.env.EVAL_REPOSITORY_ID;
if (!repositoryId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(repositoryId)) {
  throw new Error('Set DB_DIAGNOSTICS_REPOSITORY_ID to the UUID of an indexed DevMind repository.');
}

const zeroVector = `[${Array(768).fill(0).join(',')}]`;

async function explain(label, sql, params) {
  const result = await pool.query(`EXPLAIN (FORMAT JSON, COSTS TRUE, VERBOSE TRUE) ${sql}`, params);
  return { label, plan: result.rows[0]['QUERY PLAN'][0] };
}

async function safeOptionalQuery(sql) {
  try { return await pool.query(sql); }
  catch (error) { return { rows: [], unavailable: error.message }; }
}

async function main() {
  const report = {
    generatedAt: new Date().toISOString(),
    safety: 'Read-only diagnostics. EXPLAIN without ANALYZE; no data or schema changes.',
    runtime: { poolMax: pool.options.max, total: pool.totalCount, idle: pool.idleCount, waiting: pool.waitingCount },
  };

  const [server, repository, tables, indexes, activity, idleTransactions, queue, extensions] = await Promise.all([
    pool.query(`SELECT current_database() AS database_name, current_setting('server_version') AS server_version,
      pg_size_pretty(pg_database_size(current_database())) AS database_size`),
    pool.query(`SELECT r.name, r.indexing_status, r.indexing_error,
      r.indexed_files, r.total_files, r.failed_files, r.skipped_files,
      r.indexing_duration_ms, r.last_indexed_at,
      COUNT(c.id)::int AS chunks, COUNT(c.embedding)::int AS embedded_chunks,
      COUNT(DISTINCT c.file_path)::int AS files,
      COUNT(*) FILTER (WHERE c.is_stale)::int AS stale_chunks,
      (SELECT COUNT(*)::int FROM code_relationships cr WHERE cr.repository_id=r.id) AS relationships
      FROM repositories r LEFT JOIN code_chunks c ON c.repository_id=r.id
      WHERE r.id=$1 GROUP BY r.id`, [repositoryId]),
    pool.query(`SELECT relname AS table_name, n_live_tup, n_dead_tup, seq_scan, seq_tup_read,
      idx_scan, last_analyze, last_autoanalyze, pg_size_pretty(pg_total_relation_size(relid)) AS total_size
      FROM pg_stat_user_tables WHERE relname IN
      ('repositories','code_chunks','code_relationships','indexing_jobs','conversations','messages','answer_feedback')
      ORDER BY pg_total_relation_size(relid) DESC`),
    pool.query(`SELECT relname AS table_name, indexrelname AS index_name,
      idx_scan, idx_tup_read, idx_tup_fetch,
      pg_size_pretty(pg_relation_size(indexrelid)) AS index_size
      FROM pg_stat_user_indexes WHERE relname IN ('code_chunks','code_relationships','indexing_jobs','repositories')
      ORDER BY relname,indexrelname`),
    pool.query(`SELECT state, COUNT(*)::int AS connections
      FROM pg_stat_activity WHERE datname=current_database() GROUP BY state ORDER BY state`),
    pool.query(`SELECT pid, application_name, backend_type,
      NOW()-xact_start AS transaction_age, NOW()-state_change AS idle_state_age,
      wait_event_type, wait_event
      FROM pg_stat_activity WHERE datname=current_database() AND state='idle in transaction'
      ORDER BY xact_start ASC NULLS LAST`),
    pool.query(`SELECT status, COUNT(*)::int AS jobs, MAX(updated_at) AS most_recent_update,
      (jsonb_agg(progress ORDER BY updated_at DESC)->0) AS latest_progress
      FROM indexing_jobs WHERE repository_id=$1 GROUP BY status ORDER BY status`, [repositoryId]),
    pool.query(`SELECT extname FROM pg_extension WHERE extname IN ('vector','pg_stat_statements') ORDER BY extname`),
  ]);

  report.server = server.rows[0];
  report.repository = repository.rows[0] || null;
  if (!report.repository) throw new Error('Repository UUID was not found in this database.');
  report.tableStats = tables.rows;
  report.indexStats = indexes.rows;
  report.connectionStates = activity.rows;
  report.idleTransactions = idleTransactions.rows;
  report.indexingJobs = queue.rows;
  report.extensions = extensions.rows.map(row => row.extname);

  const plans = [];
  plans.push(await explain('semantic_vector_top_k',
    `SELECT id,file_path,start_line,end_line FROM code_chunks
     WHERE repository_id=$1 AND is_stale=false AND embedding IS NOT NULL
     ORDER BY embedding <=> $2::vector LIMIT 30`, [repositoryId, zeroVector]));
  // Mirror the production retrieval strategy: independent indexed match branches
  // combined with UNION ALL, then deduplicated/ranked by chunk id.
  plans.push(await explain('keyword_hybrid_union_all',
    `WITH matches AS (
       SELECT id, ts_rank_cd(search_vector, websearch_to_tsquery('english',$2)) AS score
       FROM code_chunks WHERE repository_id=$1 AND is_stale=false
         AND search_vector @@ websearch_to_tsquery('english',$2)
       UNION ALL
       SELECT id, 0.75::float AS score
       FROM code_chunks WHERE repository_id=$1 AND is_stale=false
         AND symbol_name IS NOT NULL AND lower(symbol_name)=ANY($3::text[])
       UNION ALL
       SELECT id, 0.35::float AS score
       FROM code_chunks WHERE repository_id=$1 AND is_stale=false
         AND file_path ILIKE ANY($4::text[])
     ), ranked AS (SELECT id,MAX(score) AS score FROM matches GROUP BY id)
     SELECT c.id,c.file_path,c.start_line,c.end_line,ranked.score
     FROM ranked JOIN code_chunks c ON c.id=ranked.id
     ORDER BY ranked.score DESC LIMIT 30`,
    [repositoryId, 'authentication login', ['authenticate','login'], ['%src/controllers/%']]));
  plans.push(await explain('keyword_full_text_branch',
    `SELECT id FROM code_chunks WHERE repository_id=$1 AND is_stale=false
     AND search_vector @@ websearch_to_tsquery('english',$2) LIMIT 30`,
    [repositoryId, 'authentication login']));
  plans.push(await explain('keyword_symbol_branch',
    `SELECT id FROM code_chunks WHERE repository_id=$1 AND is_stale=false
     AND symbol_name IS NOT NULL AND lower(symbol_name)=ANY($2::text[]) LIMIT 30`,
    [repositoryId, ['authenticate','login']]));
  plans.push(await explain('related_file_expansion',
    `SELECT id,file_path,start_line,end_line FROM code_chunks
     WHERE repository_id=$1 AND is_stale=false AND file_path=ANY(ARRAY['src/controllers/auth.js']::text[])
     ORDER BY file_path,start_line LIMIT 48`, [repositoryId]));
  plans.push(await explain('relationship_lookup',
    `SELECT source_file,target_specifier FROM code_relationships
     WHERE repository_id=$1 AND source_file=ANY(ARRAY['src/controllers/auth.js']::text[])
     ORDER BY source_file,target_specifier`, [repositoryId]));
  plans.push(await explain('indexing_job_claim',
    `SELECT id FROM indexing_jobs WHERE status='queued' AND available_at<=NOW()
     ORDER BY created_at ASC LIMIT 1 FOR UPDATE SKIP LOCKED`, []));
  report.queryPlans = plans;

  const pgss = await safeOptionalQuery(`SELECT queryid::text, calls, round(mean_exec_time::numeric,2) AS mean_ms,
      round(max_exec_time::numeric,2) AS max_ms, rows
    FROM pg_stat_statements ORDER BY total_exec_time DESC LIMIT 15`);
  report.pgStatStatements = pgss.unavailable
    ? { available: false, reason: 'pg_stat_statements is not enabled or accessible; query text was intentionally not collected.' }
    : { available: true, topByTotalTime: pgss.rows };

  const output = path.resolve(process.env.DB_DIAGNOSTICS_OUTPUT || 'evaluation/db-diagnostics.json');
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, JSON.stringify(report, null, 2));
  process.stdout.write(`Diagnostics saved to ${output}\n`);
  process.stdout.write(JSON.stringify({ repository: report.repository, runtime: report.runtime,
    tableCount: report.tableStats.length, indexCount: report.indexStats.length,
    queryPlans: report.queryPlans.map(item => item.label), pgStatStatements: report.pgStatStatements.available }, null, 2) + '\n');
}

main().catch(error => { process.stderr.write(`${error.stack || error.message}\n`); process.exitCode = 1; })
  .finally(() => pool.end());
