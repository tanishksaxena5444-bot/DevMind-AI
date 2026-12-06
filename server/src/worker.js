const { migrate } = require('./db/migrate');
const { pool } = require('./db');
const { runWorker } = require('./services/indexing/worker');
const logger = require('./lib/logger');

async function start() {
  await migrate();
  await pool.query(`UPDATE indexing_jobs SET status=CASE WHEN cancel_requested THEN 'cancelled' ELSE 'queued' END,available_at=NOW(),finished_at=CASE WHEN cancel_requested THEN NOW() ELSE NULL END,updated_at=NOW() WHERE status='running' AND COALESCE(heartbeat_at,started_at) < NOW()-INTERVAL '2 minutes'`);
  await pool.query(`UPDATE repositories SET indexing_status='queued',updated_at=NOW() WHERE indexing_status='indexing' AND EXISTS (SELECT 1 FROM indexing_jobs j WHERE j.repository_id=repositories.id AND j.status='queued')`);
  await pool.query(`UPDATE repositories SET indexing_status='cancelled',indexing_error='Cancelled by user',updated_at=NOW() WHERE indexing_status='indexing' AND EXISTS (SELECT 1 FROM indexing_jobs j WHERE j.repository_id=repositories.id AND j.status='cancelled')`);
  await runWorker();
}
start().catch(error => { logger.fatal({ err: error }, 'Indexing worker failed to start'); process.exit(1); }).finally(async () => pool.end());
