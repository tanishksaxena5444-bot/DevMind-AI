ALTER TABLE indexing_jobs ADD COLUMN IF NOT EXISTS heartbeat_at timestamptz;
CREATE INDEX IF NOT EXISTS indexing_jobs_heartbeat_idx ON indexing_jobs(status, heartbeat_at) WHERE status='running';
