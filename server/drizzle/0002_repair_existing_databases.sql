-- Idempotent compatibility migration for databases created by earlier DevMind builds.
-- Safe to run repeatedly; preserves existing repository and conversation data.
CREATE EXTENSION IF NOT EXISTS vector;

-- Users: an older schema used a NOT NULL `password` column while the current
-- application writes `password_hash`. Copy legacy hashes where possible, then
-- remove the obsolete column so new registrations are not rejected.
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash varchar(255);
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'users' AND column_name = 'password'
  ) THEN
    EXECUTE 'UPDATE users SET password_hash = COALESCE(password_hash, password) WHERE password_hash IS NULL';
    EXECUTE 'ALTER TABLE users DROP COLUMN password';
  END IF;
END $$;

-- Repository metadata added after the first schema revision.
ALTER TABLE repositories ADD COLUMN IF NOT EXISTS github_id varchar(100);
ALTER TABLE repositories ADD COLUMN IF NOT EXISTS github_url varchar(500);
ALTER TABLE repositories ADD COLUMN IF NOT EXISTS default_branch varchar(255);
ALTER TABLE repositories ADD COLUMN IF NOT EXISTS indexing_status varchar(20) NOT NULL DEFAULT 'pending';
ALTER TABLE repositories ADD COLUMN IF NOT EXISTS indexing_error text;
ALTER TABLE repositories ADD COLUMN IF NOT EXISTS indexed_files integer NOT NULL DEFAULT 0;
ALTER TABLE repositories ADD COLUMN IF NOT EXISTS total_files integer NOT NULL DEFAULT 0;

-- Chunk metadata required by incremental indexing and hybrid retrieval.
ALTER TABLE code_chunks ADD COLUMN IF NOT EXISTS blob_sha varchar(80);
ALTER TABLE code_chunks ADD COLUMN IF NOT EXISTS embedding vector(768);
ALTER TABLE code_chunks ADD COLUMN IF NOT EXISTS search_vector tsvector;
UPDATE code_chunks
SET search_vector = to_tsvector('english', COALESCE(content, ''))
WHERE search_vector IS NULL;

-- Persistent chat tables (CREATE IF NOT EXISTS also repairs databases that
-- never received the conversations/feedback portion of the initial migration).
CREATE TABLE IF NOT EXISTS conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  repository_id uuid REFERENCES repositories(id) ON DELETE SET NULL,
  title varchar(255) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role varchar(20) NOT NULL,
  content text NOT NULL,
  sources jsonb NOT NULL DEFAULT '[]',
  model varchar(100),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS answer_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message_id uuid REFERENCES messages(id) ON DELETE SET NULL,
  rating integer NOT NULL CHECK (rating IN (-1, 1)),
  comment text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ON CONFLICT(owner_id, github_id) requires a matching unique index.
CREATE UNIQUE INDEX IF NOT EXISTS repositories_owner_github_unique
  ON repositories(owner_id, github_id);
CREATE UNIQUE INDEX IF NOT EXISTS answer_feedback_owner_message_unique
  ON answer_feedback(owner_id, message_id);
CREATE INDEX IF NOT EXISTS code_chunks_repository_idx ON code_chunks(repository_id);
CREATE INDEX IF NOT EXISTS code_chunks_search_gin_idx ON code_chunks USING gin(search_vector);
CREATE INDEX IF NOT EXISTS conversations_owner_updated_idx ON conversations(owner_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS messages_conversation_created_idx ON messages(conversation_id, created_at);
