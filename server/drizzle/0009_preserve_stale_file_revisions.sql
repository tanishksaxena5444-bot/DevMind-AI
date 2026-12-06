-- Keep the last successfully indexed revision when a changed file cannot be
-- refreshed, but exclude that revision from AI retrieval until it is updated.
ALTER TABLE code_chunks ADD COLUMN IF NOT EXISTS is_stale boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS code_chunks_repository_fresh_idx
  ON code_chunks(repository_id, is_stale) WHERE is_stale = false;
