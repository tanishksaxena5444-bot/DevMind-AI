-- Additive metadata for language-aware chunking and source-derived module relationships.
ALTER TABLE code_chunks ADD COLUMN IF NOT EXISTS language varchar(40) NOT NULL DEFAULT 'text';
ALTER TABLE code_chunks ADD COLUMN IF NOT EXISTS symbol_name varchar(255);
ALTER TABLE code_chunks ADD COLUMN IF NOT EXISTS symbol_type varchar(40) NOT NULL DEFAULT 'module';
ALTER TABLE code_chunks ADD COLUMN IF NOT EXISTS branch varchar(255);
ALTER TABLE code_chunks ADD COLUMN IF NOT EXISTS git_sha varchar(80);
CREATE INDEX IF NOT EXISTS code_chunks_repository_language_idx ON code_chunks(repository_id, language);
CREATE INDEX IF NOT EXISTS code_chunks_repository_symbol_idx ON code_chunks(repository_id, symbol_name) WHERE symbol_name IS NOT NULL;

CREATE TABLE IF NOT EXISTS code_relationships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  repository_id uuid NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
  source_file varchar(1000) NOT NULL,
  target_specifier varchar(1000) NOT NULL,
  relationship_type varchar(40) NOT NULL,
  source_sha varchar(80),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(repository_id, source_file, target_specifier, relationship_type)
);
CREATE INDEX IF NOT EXISTS code_relationships_source_idx ON code_relationships(repository_id, source_file);
CREATE INDEX IF NOT EXISTS code_relationships_target_idx ON code_relationships(repository_id, target_specifier);
