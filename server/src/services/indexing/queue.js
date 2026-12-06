const { pool } = require('../../db');

async function enqueueIndex({ repositoryId, ownerId, githubOwner, githubRepo, force = false }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const active = await client.query(
      `SELECT id,status FROM indexing_jobs
       WHERE repository_id=$1 AND status IN ('queued','running') FOR UPDATE`,
      [repositoryId]
    );
    if (active.rowCount) {
      await client.query('COMMIT');
      return { id: active.rows[0].id, status: active.rows[0].status, duplicate: true };
    }
    const inserted = await client.query(
      `INSERT INTO indexing_jobs(repository_id,owner_id,github_owner,github_repo,force,status)
       VALUES($1,$2,$3,$4,$5,'queued') RETURNING id,status`,
      [repositoryId, ownerId, githubOwner, githubRepo, force]
    );
    await client.query(
      `UPDATE repositories SET indexing_status='queued',indexing_error=NULL,updated_at=NOW()
       WHERE id=$1 AND owner_id=$2`, [repositoryId, ownerId]
    );
    await client.query('COMMIT');
    return { ...inserted.rows[0], duplicate: false };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    if (error.code === '23505') {
      const existing = await pool.query(`SELECT id,status FROM indexing_jobs WHERE repository_id=$1 AND status IN ('queued','running')`, [repositoryId]);
      if (existing.rowCount) return { ...existing.rows[0], duplicate: true };
    }
    throw error;
  } finally { client.release(); }
}

async function listJobs(repositoryId, ownerId, limit = 10) {
  const result = await pool.query(
    `SELECT j.id,j.status,j.attempts,j.max_attempts AS "maxAttempts",j.progress,j.error,j.cancel_requested AS "cancelRequested",
            j.started_at AS "startedAt",j.finished_at AS "finishedAt",j.created_at AS "createdAt"
     FROM indexing_jobs j JOIN repositories r ON r.id=j.repository_id
     WHERE j.repository_id=$1 AND j.owner_id=$2 AND r.owner_id=$2
     ORDER BY j.created_at DESC LIMIT $3`, [repositoryId, ownerId, Math.max(1, Math.min(limit, 50))]
  );
  return result.rows;
}

async function cancelJob(jobId, ownerId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `UPDATE indexing_jobs SET
         status=CASE WHEN status='queued' THEN 'cancelled' ELSE status END,
         cancel_requested=CASE WHEN status='running' THEN true ELSE cancel_requested END,
         error=CASE WHEN status='queued' THEN 'Cancelled by user' ELSE error END,
         finished_at=CASE WHEN status='queued' THEN NOW() ELSE finished_at END,
         updated_at=NOW()
       WHERE id=$1 AND owner_id=$2 AND status IN ('queued','running')
       RETURNING repository_id,status,cancel_requested`, [jobId, ownerId]
    );
    if (result.rowCount && result.rows[0].status === 'cancelled') {
      await client.query(`UPDATE repositories SET indexing_status='cancelled',indexing_error='Cancelled by user',updated_at=NOW() WHERE id=$1`, [result.rows[0].repository_id]);
    }
    await client.query('COMMIT');
    return result.rowCount ? { status: result.rows[0].status, cancelRequested: result.rows[0].cancel_requested } : null;
  } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
  finally { client.release(); }
}

async function retryJob(jobId, ownerId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `SELECT * FROM indexing_jobs WHERE id=$1 AND owner_id=$2 AND status IN ('failed','cancelled') FOR UPDATE`, [jobId, ownerId]
    );
    if (!result.rowCount) { await client.query('ROLLBACK'); return null; }
    const old = result.rows[0];
    const active = await client.query(`SELECT id FROM indexing_jobs WHERE repository_id=$1 AND status IN ('queued','running')`, [old.repository_id]);
    if (active.rowCount) { await client.query('ROLLBACK'); return { id: active.rows[0].id, duplicate: true }; }
    const created = await client.query(
      `INSERT INTO indexing_jobs(repository_id,owner_id,github_owner,github_repo,force,status)
       VALUES($1,$2,$3,$4,$5,'queued') RETURNING id,status`,
      [old.repository_id, old.owner_id, old.github_owner, old.github_repo, old.force]
    );
    await client.query(`UPDATE repositories SET indexing_status='queued',indexing_error=NULL,updated_at=NOW() WHERE id=$1`, [old.repository_id]);
    await client.query('COMMIT');
    return created.rows[0];
  } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
  finally { client.release(); }
}

async function getJob(jobId, ownerId) {
  const result = await pool.query(
    `SELECT j.id,j.repository_id AS "repositoryId",j.status,j.attempts,j.max_attempts AS "maxAttempts",
            j.progress,j.error,j.cancel_requested AS "cancelRequested",j.available_at AS "availableAt",j.started_at AS "startedAt",
            j.finished_at AS "finishedAt",j.created_at AS "createdAt"
     FROM indexing_jobs j WHERE j.id=$1 AND j.owner_id=$2`, [jobId, ownerId]
  );
  return result.rows[0] || null;
}

module.exports = { enqueueIndex, getJob, listJobs, cancelJob, retryJob };
