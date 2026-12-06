ALTER TABLE repositories ADD COLUMN IF NOT EXISTS failed_files integer NOT NULL DEFAULT 0;
ALTER TABLE repositories ADD COLUMN IF NOT EXISTS skipped_files integer NOT NULL DEFAULT 0;
ALTER TABLE repositories ADD COLUMN IF NOT EXISTS indexing_duration_ms bigint NOT NULL DEFAULT 0;
ALTER TABLE repositories ADD COLUMN IF NOT EXISTS last_indexed_at timestamptz;
CREATE INDEX IF NOT EXISTS repositories_owner_status_idx ON repositories(owner_id,indexing_status,updated_at DESC);
