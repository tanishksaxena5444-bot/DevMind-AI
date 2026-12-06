ALTER TABLE messages
  ADD COLUMN IF NOT EXISTS citation_audit JSONB NOT NULL DEFAULT '{"status":"missing","citationCount":0,"verifiedCount":0,"invalidCount":0,"citations":[]}';
