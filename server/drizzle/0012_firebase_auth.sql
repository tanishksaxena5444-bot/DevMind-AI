-- Firebase Authentication owns credentials and sessions. DevMind keeps its internal
-- UUID user IDs so existing repository/conversation foreign keys remain unchanged.
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS firebase_uid varchar(128);
CREATE UNIQUE INDEX IF NOT EXISTS users_firebase_uid_unique
  ON users(firebase_uid) WHERE firebase_uid IS NOT NULL;
