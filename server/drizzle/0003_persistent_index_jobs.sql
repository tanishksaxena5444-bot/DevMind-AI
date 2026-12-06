-- PostgreSQL-backed durable indexing queue. Uses SKIP LOCKED so multiple workers
-- can safely claim jobs without Redis or an in-memory promise dependency.
CREATE TABLE IF NOT EXISTS indexing_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  repository_id uuid NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  github_owner varchar(255) NOT NULL,
  github_repo varchar(255) NOT NULL,
  force boolean NOT NULL DEFAULT false,
  status varchar(20) NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued','running','completed','failed','cancelled')),
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 4,
  progress jsonb NOT NULL DEFAULT '{"discovered":0,"processed":0,"failed":0,"chunks":0}'::jsonb,
  error text,
  available_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS indexing_jobs_claim_idx
  ON indexing_jobs(status, available_at, created_at)
  WHERE status IN ('queued','running');
CREATE INDEX IF NOT EXISTS indexing_jobs_repository_idx
  ON indexing_jobs(repository_id, created_at DESC);
-- One active job per repository; completed/failed history is retained.
CREATE UNIQUE INDEX IF NOT EXISTS indexing_jobs_one_active_per_repo
  ON indexing_jobs(repository_id)
  WHERE status IN ('queued','running');
