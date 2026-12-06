'use strict';

class FirebaseIdentityConflictError extends Error {
  constructor(message = 'This email is already linked to another account. Sign in to that account or verify the email address before linking.') {
    super(message);
    this.name = 'FirebaseIdentityConflictError';
    this.statusCode = 409;
  }
}

async function syncFirebaseUser(pool, claims) {
  const uid = claims?.uid;
  const email = typeof claims?.email === 'string' ? claims.email.trim().toLowerCase() : '';
  if (!uid || !email) throw new FirebaseIdentityConflictError('Your Firebase account must have a valid email address.');

  const displayName = (typeof claims.name === 'string' && claims.name.trim())
    || email.split('@')[0]
    || 'Developer';
  const name = displayName.slice(0, 100);

  const existing = await pool.query(
    'SELECT id, name, email FROM users WHERE firebase_uid = $1 LIMIT 1',
    [uid]
  );

  if (existing.rows[0]) {
    if (existing.rows[0].name === name && existing.rows[0].email === email) return existing.rows[0];
    try {
      const updated = await pool.query(
        `UPDATE users SET name = $2, email = $3, password_hash = NULL
         WHERE id = $1
         RETURNING id, name, email`,
        [existing.rows[0].id, name, email]
      );
      return updated.rows[0];
    } catch (error) {
      if (error.code === '23505') throw new FirebaseIdentityConflictError('This email address is already associated with another DevMind account.');
      throw error;
    }
  }

  try {
    const inserted = await pool.query(
      `INSERT INTO users (name, email, password_hash, firebase_uid)
       VALUES ($1, $2, NULL, $3)
       RETURNING id, name, email`,
      [name, email, uid]
    );
    return inserted.rows[0];
  } catch (error) {
    if (error.code !== '23505') throw error;

    // Preserve ownership of legacy DevMind records only when Firebase confirms
    // that the user controls the matching email address.
    if (claims.email_verified === true) {
      const linked = await pool.query(
        `UPDATE users SET firebase_uid = $1, name = $2, password_hash = NULL
         WHERE lower(email) = $3 AND firebase_uid IS NULL
         RETURNING id, name, email`,
        [uid, name, email]
      );
      if (linked.rows[0]) return linked.rows[0];
    }

    const raced = await pool.query(
      'SELECT id, name, email FROM users WHERE firebase_uid = $1 LIMIT 1',
      [uid]
    );
    if (raced.rows[0]) return raced.rows[0];
    throw new FirebaseIdentityConflictError();
  }
}

module.exports = { syncFirebaseUser, FirebaseIdentityConflictError };
