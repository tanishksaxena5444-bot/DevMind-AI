const { pool } = require('../../db');
const env = require('../../config/env');

async function getPreferences(userId) {
  const result = await pool.query('SELECT generation_provider AS "generationProvider",fallback_enabled AS "fallbackEnabled" FROM user_ai_preferences WHERE user_id=$1', [userId]);
  if (result.rowCount) return result.rows[0];
  return { generationProvider: env.GEMINI_API_KEY ? 'gemini' : 'ollama', fallbackEnabled: true };
}

async function savePreferences(userId, { generationProvider, fallbackEnabled }) {
  if (generationProvider === 'gemini' && !env.GEMINI_API_KEY) {
    const error = new Error('Gemini is not configured on the server. Add GEMINI_API_KEY before selecting it.'); error.status = 409; throw error;
  }
  const result = await pool.query(
    `INSERT INTO user_ai_preferences(user_id,generation_provider,fallback_enabled) VALUES($1,$2,$3)
     ON CONFLICT(user_id) DO UPDATE SET generation_provider=EXCLUDED.generation_provider,fallback_enabled=EXCLUDED.fallback_enabled,updated_at=NOW()
     RETURNING generation_provider AS "generationProvider",fallback_enabled AS "fallbackEnabled"`,
    [userId, generationProvider, fallbackEnabled]
  );
  return result.rows[0];
}

module.exports = { getPreferences, savePreferences };
