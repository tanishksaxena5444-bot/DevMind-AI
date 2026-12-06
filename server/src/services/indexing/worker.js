const { pool } = require('../../db');
const { runIndex } = require('./indexer');
const logger = require('../../lib/logger');

async function claimJob() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `SELECT * FROM indexing_jobs
       WHERE status='queued' AND available_at <= NOW()
       ORDER BY created_at ASC
       LIMIT 1 FOR UPDATE SKIP LOCKED`
    );
    if (!result.rowCount) { await client.query('COMMIT'); return null; }
    const job = result.rows[0];
    await client.query(`UPDATE indexing_jobs SET status='running',attempts=attempts+1,started_at=NOW(),heartbeat_at=NOW(),updated_at=NOW() WHERE id=$1`, [job.id]);
    await client.query(`UPDATE repositories SET indexing_status='indexing',indexing_error=NULL,updated_at=NOW() WHERE id=$1`, [job.repository_id]);
    await client.query('COMMIT');
    return { ...job, attempts: job.attempts + 1 };
  } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
  finally { client.release(); }
}

async function processOne() {
  const job = await claimJob();
  if (!job) return false;
  const heartbeat = setInterval(() => { pool.query(`UPDATE indexing_jobs SET heartbeat_at=NOW(),updated_at=NOW() WHERE id=$1 AND status='running' AND attempts=$2`, [job.id, job.attempts]).catch(error => logger.warn({ jobId: job.id, err: error }, 'Could not update indexing heartbeat')); }, 30000);
  heartbeat.unref?.();
  try {
    const result = await runIndex(job.repository_id, job.github_owner, job.github_repo, job.owner_id, job.id, job.force, job.attempts);
    const current = await pool.query('SELECT status,cancel_requested,attempts FROM indexing_jobs WHERE id=$1', [job.id]);
    if (current.rows[0]?.attempts !== job.attempts || current.rows[0]?.status !== 'running') return true;
    if ((current.rows[0]?.status === 'cancelled' || current.rows[0]?.cancel_requested)) { await pool.query(`UPDATE indexing_jobs SET status='cancelled',error='Cancelled by user',finished_at=NOW(),updated_at=NOW() WHERE id=$1`, [job.id]); await pool.query(`UPDATE repositories SET indexing_status='cancelled',indexing_error='Cancelled by user',updated_at=NOW() WHERE id=$1`, [job.repository_id]); return true; }
    await pool.query(
      `UPDATE indexing_jobs SET status='completed',progress=$1::jsonb,error=NULL,finished_at=NOW(),updated_at=NOW() WHERE id=$2`,
      [JSON.stringify({ discovered: result.discoveredFiles, processed: result.files, failed: result.failedFiles, skipped: result.skippedFiles, chunks: result.chunks, repositoryStatus: result.repositoryStatus, treeTruncated: result.treeTruncated }), job.id]
    );
    logger.info({ jobId: job.id, repositoryId: job.repository_id, ...result }, 'Indexing job completed');
  } catch (error) {
    const latest = await pool.query('SELECT status,cancel_requested,attempts FROM indexing_jobs WHERE id=$1', [job.id]);
    if (latest.rows[0]?.attempts !== job.attempts || latest.rows[0]?.status !== 'running') return true;
    if ((latest.rows[0]?.status === 'cancelled' || latest.rows[0]?.cancel_requested)) {
      await pool.query(`UPDATE indexing_jobs SET status='cancelled',error='Cancelled by user',finished_at=NOW(),updated_at=NOW() WHERE id=$1`, [job.id]);
      await pool.query(`UPDATE repositories SET indexing_status='cancelled',indexing_error='Cancelled by user',updated_at=NOW() WHERE id=$1`, [job.repository_id]);
      return true;
    }
    const retry = job.attempts < job.max_attempts;
    const delaySeconds = Math.min(900, 15 * (2 ** Math.max(0, job.attempts - 1)));
    await pool.query(
      `UPDATE indexing_jobs SET status=$1,error=$2,available_at=CASE WHEN $1='queued' THEN NOW()+($3 * INTERVAL '1 second') ELSE available_at END,finished_at=CASE WHEN $1='failed' THEN NOW() ELSE NULL END,updated_at=NOW() WHERE id=$4`,
      [retry ? 'queued' : 'failed', error.message, delaySeconds, job.id]
    );
    if (retry) await pool.query(`UPDATE repositories SET indexing_status='queued',indexing_error=$1,updated_at=NOW() WHERE id=$2`, [error.message, job.repository_id]);
    else await pool.query(`UPDATE repositories SET indexing_status='failed',indexing_error=$1,updated_at=NOW() WHERE id=$2`, [error.message, job.repository_id]);
    logger.error({ jobId: job.id, repositoryId: job.repository_id, retry, err: error }, 'Indexing job failed');
  } finally { clearInterval(heartbeat); }
  return true;
}

async function recoverStaleJobs() {
  const recovered = await pool.query(
    `UPDATE indexing_jobs SET status=CASE WHEN cancel_requested THEN 'cancelled' ELSE 'queued' END,
       available_at=NOW(),finished_at=CASE WHEN cancel_requested THEN NOW() ELSE NULL END,
       error=CASE WHEN cancel_requested THEN 'Cancelled by user' ELSE COALESCE(error,'Worker heartbeat expired; job requeued') END,
       updated_at=NOW()
     WHERE status='running' AND COALESCE(heartbeat_at,started_at) < NOW()-INTERVAL '2 minutes'
     RETURNING repository_id,status`
  );
  for (const row of recovered.rows) {
    await pool.query(`UPDATE repositories SET indexing_status=$1,indexing_error=$2,updated_at=NOW() WHERE id=$3`,
      [row.status === 'cancelled' ? 'cancelled' : 'queued', row.status === 'cancelled' ? 'Cancelled by user' : 'Worker heartbeat expired; job requeued', row.repository_id]);
  }
  return recovered.rowCount;
}

async function runWorker({ pollMs = 2000 } = {}) {
  logger.info({ pollMs }, 'Indexing worker started');
  let stopping = false;
  let lastRecovery = 0;
  const stop = () => { stopping = true; };
  process.once('SIGINT', stop); process.once('SIGTERM', stop);
  while (!stopping) {
    try { if (Date.now() - lastRecovery > 60000) { const count = await recoverStaleJobs(); lastRecovery = Date.now(); if (count) logger.warn({ count }, 'Recovered stale indexing jobs'); } const processed = await processOne(); if (!processed) await new Promise(resolve => setTimeout(resolve, pollMs)); }
    catch (error) { logger.error({ err: error }, 'Indexing worker loop failed'); await new Promise(resolve => setTimeout(resolve, pollMs)); }
  }
}

module.exports = { runWorker, processOne, claimJob, recoverStaleJobs };
