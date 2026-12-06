CREATE TABLE IF NOT EXISTS user_ai_preferences (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  generation_provider varchar(20) NOT NULL DEFAULT 'ollama' CHECK (generation_provider IN ('gemini','ollama')),
  fallback_enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
