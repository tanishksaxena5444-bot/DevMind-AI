
const { pool } = require('../../db');
const { runIndex } = require('./indexer');
const logger = require('../../lib/logger');

let stopping = false;
let workerPromise = null;
let wakeUp = null;

async function claimJob() {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const result = await client.query(
      `SELECT * FROM indexing_jobs
       WHERE status = 'queued' AND available_at <= NOW()
       ORDER BY created_at ASC
       LIMIT 1 FOR UPDATE SKIP LOCKED`
    );

    if (!result.rowCount) {
      await client.query('COMMIT');
      return null;
    }

    const job = result.rows[0];

    await client.query(
      `UPDATE indexing_jobs
       SET status = 'running',
           attempts = attempts + 1,
           started_at = NOW(),
           heartbeat_at = NOW(),
           updated_at = NOW()
       WHERE id = $1`,
      [job.id]
    );

    await client.query(
      `UPDATE repositories
       SET indexing_status = 'indexing',
           indexing_error = NULL,
           updated_at = NOW()
       WHERE id = $1`,
      [job.repository_id]
    );

    await client.query('COMMIT');

    return { ...job, attempts: job.attempts + 1 };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function processOne() {
  const job = await claimJob();

  if (!job) return false;

  const heartbeat = setInterval(() => {
    pool.query(
      `UPDATE indexing_jobs
       SET heartbeat_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND status = 'running' AND attempts = $2`,
      [job.id, job.attempts]
    ).catch(error =>
      logger.warn(
        { jobId: job.id, err: error },
        'Could not update indexing heartbeat'
      )
    );
  }, 30000);

  heartbeat.unref?.();

  try {
    const result = await runIndex(
      job.repository_id,
      job.github_owner,
      job.github_repo,
      job.owner_id,
      job.id,
      job.force,
      job.attempts
    );

    const current = await pool.query(
      'SELECT status, cancel_requested, attempts FROM indexing_jobs WHERE id = $1',
      [job.id]
    );

    if (
      current.rows[0]?.attempts !== job.attempts ||
      current.rows[0]?.status !== 'running'
    ) {
      return true;
    }

    if (current.rows[0]?.cancel_requested) {
      await pool.query(
        `UPDATE indexing_jobs
         SET status = 'cancelled',
             error = 'Cancelled by user',
             finished_at = NOW(),
             updated_at = NOW()
         WHERE id = $1`,
        [job.id]
      );

      await pool.query(
        `UPDATE repositories
         SET indexing_status = 'cancelled',
             indexing_error = 'Cancelled by user',
             updated_at = NOW()
         WHERE id = $1`,
        [job.repository_id]
      );

      return true;
    }

   const completed = await pool.query(
  `UPDATE indexing_jobs
   SET status = 'completed',
       progress = $1::jsonb,
       error = NULL,
       finished_at = NOW(),
       updated_at = NOW()
   WHERE id = $2
     AND status = 'running'
     AND attempts = $3
     AND cancel_requested = false
   RETURNING id`,
  [
    JSON.stringify({
      discovered: result.discoveredFiles,
      processed: result.files,
      failed: result.failedFiles,
      skipped: result.skippedFiles,
      chunks: result.chunks,
      repositoryStatus: result.repositoryStatus,
      treeTruncated: result.treeTruncated
    }),
    job.id,
    job.attempts
  ]
);

if (!completed.rowCount) {
  const latest = await pool.query(
    `SELECT status, cancel_requested, attempts
     FROM indexing_jobs
     WHERE id = $1`,
    [job.id]
  );

  if (
    latest.rows[0]?.status === 'running' &&
    latest.rows[0]?.attempts === job.attempts &&
    latest.rows[0]?.cancel_requested
  ) {
    const cancelled = await pool.query(
      `UPDATE indexing_jobs
       SET status = 'cancelled',
           error = 'Cancelled by user',
           finished_at = NOW(),
           updated_at = NOW()
       WHERE id = $1
         AND status = 'running'
         AND attempts = $2
         AND cancel_requested = true
       RETURNING repository_id`,
      [job.id, job.attempts]
    );

    if (cancelled.rowCount) {
      await pool.query(
        `UPDATE repositories
         SET indexing_status = 'cancelled',
             indexing_error = 'Cancelled by user',
             updated_at = NOW()
         WHERE id = $1`,
        [cancelled.rows[0].repository_id]
      );
    }
  }

  return true;
}

    logger.info(
      { jobId: job.id, repositoryId: job.repository_id, ...result },
      'Indexing job completed'
    );

  } catch (error) {
    const latest = await pool.query(
      'SELECT status, cancel_requested, attempts FROM indexing_jobs WHERE id = $1',
      [job.id]
    );

    if (
      latest.rows[0]?.attempts !== job.attempts ||
      latest.rows[0]?.status !== 'running'
    ) {
      return true;
    }

    if (latest.rows[0]?.cancel_requested) {
      await pool.query(
        `UPDATE indexing_jobs
         SET status = 'cancelled',
             error = 'Cancelled by user',
             finished_at = NOW(),
             updated_at = NOW()
         WHERE id = $1`,
        [job.id]
      );

      await pool.query(
        `UPDATE repositories
         SET indexing_status = 'cancelled',
             indexing_error = 'Cancelled by user',
             updated_at = NOW()
         WHERE id = $1`,
        [job.repository_id]
      );

      return true;
    }

    const retry = job.attempts < job.max_attempts;
    const delaySeconds = Math.min(
      900,
      15 * (2 ** Math.max(0, job.attempts - 1))
    );

    await pool.query(
  `UPDATE indexing_jobs
   SET status = $1::varchar,
       error = $2,
       available_at = CASE
         WHEN $1::varchar = 'queued'
         THEN NOW() + ($3 * INTERVAL '1 second')
         ELSE available_at
       END,
       finished_at = CASE
         WHEN $1::varchar = 'failed' THEN NOW()
         ELSE NULL
       END,
       updated_at = NOW()
   WHERE id = $4`,
  [
    retry ? 'queued' : 'failed',
    error.message,
    delaySeconds,
    job.id
  ]
);

    if (retry) {
      await pool.query(
        `UPDATE repositories
         SET indexing_status = 'queued',
             indexing_error = $1,
             updated_at = NOW()
         WHERE id = $2`,
        [error.message, job.repository_id]
      );
    } else {
      await pool.query(
        `UPDATE repositories
         SET indexing_status = 'failed',
             indexing_error = $1,
             updated_at = NOW()
         WHERE id = $2`,
        [error.message, job.repository_id]
      );
    }

    logger.error(
      { jobId: job.id, repositoryId: job.repository_id, retry, err: error },
      'Indexing job failed'
    );

  } finally {
    clearInterval(heartbeat);
  }

  return true;
}

async function recoverStaleJobs() {
  const recovered = await pool.query(
  `UPDATE indexing_jobs
   SET status = CASE
         WHEN cancel_requested = true THEN 'cancelled'
         WHEN attempts < max_attempts THEN 'queued'
         ELSE 'failed'
       END,
       available_at = NOW(),
       finished_at = CASE
         WHEN cancel_requested = true OR attempts >= max_attempts
           THEN NOW()
         ELSE NULL
       END,
       error = CASE
         WHEN cancel_requested = true
           THEN 'Cancelled by user'
         WHEN attempts < max_attempts
           THEN COALESCE(error, 'Worker heartbeat expired; job requeued')
         ELSE COALESCE(error, 'Worker heartbeat expired; maximum attempts exhausted')
       END,
       updated_at = NOW()
   WHERE status = 'running'
     AND COALESCE(heartbeat_at, started_at) < NOW() - INTERVAL '2 minutes'
   RETURNING repository_id, status, error`,
  []
);

for (const job of recovered.rows) {
  await pool.query(
    `UPDATE repositories
     SET indexing_status = $1,
         indexing_error = CASE
           WHEN $1 = 'queued' THEN NULL
           ELSE $2
         END,
         updated_at = NOW()
     WHERE id = $3`,
    [job.status, job.error, job.repository_id]
  );
}

  return recovered.rowCount;
}

async function runWorker({ pollMs = 2000 } = {}) {
  if (workerPromise) return workerPromise;

  stopping = false;

  workerPromise = (async () => {
    logger.info({ pollMs }, 'Indexing worker started');

    let lastRecovery = 0;

    while (!stopping) {
      try {
        if (Date.now() - lastRecovery > 60000) {
          const count = await recoverStaleJobs();
          lastRecovery = Date.now();

          if (count) {
            logger.warn({ count }, 'Recovered stale indexing jobs');
          }
        }

        if (stopping) break;

        const processed = await processOne();

        if (!processed && !stopping) {
          await new Promise(resolve => {
            const timer = setTimeout(() => {
              wakeUp = null;
              resolve();
            }, pollMs);

            wakeUp = () => {
              clearTimeout(timer);
              wakeUp = null;
              resolve();
            };

            if (stopping) wakeUp();
          });
        }
      } catch (error) {
        logger.error({ err: error }, 'Indexing worker loop failed');

        if (!stopping) {
          await new Promise(resolve => setTimeout(resolve, pollMs));
        }
      }
    }

    logger.info('Indexing worker stopped');
  })();

  try {
    await workerPromise;
  } finally {
    workerPromise = null;
  }
}

async function stopWorker() {
  if (!workerPromise) return;

  logger.info('Stopping indexing worker');

  stopping = true;
  wakeUp?.();

  await workerPromise;

  logger.info('Indexing worker shutdown complete');
}

module.exports = {
  runWorker,
  stopWorker,
  processOne,
  claimJob,
  recoverStaleJobs
};
