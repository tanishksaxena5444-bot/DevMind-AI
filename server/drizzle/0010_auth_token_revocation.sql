-- Legacy JWT session-version column retained for migration compatibility.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS token_version integer NOT NULL DEFAULT 0;
