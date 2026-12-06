const fs = require('node:fs/promises');
const path = require('node:path');
const { pool } = require('./index');
const logger = require('../lib/logger');

const migrationFiles = [
  '0001_init.sql',
  '0002_repair_existing_databases.sql',
  '0003_persistent_index_jobs.sql',
  '0004_code_intelligence_metadata.sql',
  '0005_indexing_observability.sql',
  '0006_ai_preferences.sql',
  '0007_index_job_cancellation.sql',
  '0008_index_worker_heartbeat.sql',
  '0009_preserve_stale_file_revisions.sql',
  '0010_auth_token_revocation.sql',
  '0011_message_citation_audit.sql',
  '0012_firebase_auth.sql',
  '0013_query_path_indexes.sql',
];

async function migrate() {
  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [741920261]);
    for (const file of migrationFiles) {
      const sql = await fs.readFile(path.join(__dirname, '../../drizzle', file), 'utf8');
      await client.query(sql);
      logger.info({ migration: file }, 'Database migration applied');
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [741920261]).catch(() => {});
    client.release();
  }
}

module.exports = { migrate };
