-- Indexes aligned with the repository-scoped retrieval and file-expansion queries.
-- All indexes are idempotent; existing data and application contracts are preserved.
CREATE INDEX IF NOT EXISTS code_chunks_repo_file_line_idx
  ON code_chunks(repository_id, file_path, start_line);

-- The symbol lookup compares lower(symbol_name) and excludes stale chunks.
CREATE INDEX IF NOT EXISTS code_chunks_repo_active_symbol_lower_idx
  ON code_chunks(repository_id, lower(symbol_name))
  WHERE is_stale = false AND symbol_name IS NOT NULL;
