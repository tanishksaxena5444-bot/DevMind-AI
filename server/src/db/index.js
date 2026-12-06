const { Pool } = require('pg');
const { drizzle } = require('drizzle-orm/node-postgres');
const env = require('../config/env');
const schema = require('./schema');

function normalizeDatabaseUrl(connectionString) {
  if (!env.databaseSsl) return connectionString;
  try {
    const url = new URL(connectionString);
    const sslMode = url.searchParams.get('sslmode');
    // pg-connection-string currently treats these as verify-full aliases and
    // warns that their semantics will change in a future major release.
    if (['prefer', 'require', 'verify-ca'].includes(sslMode)) {
      url.searchParams.set('sslmode', 'verify-full');
    }
    return url.toString();
  } catch {
    return connectionString;
  }
}

const pool = new Pool({
  connectionString: normalizeDatabaseUrl(env.DATABASE_URL),
  ssl: env.databaseSsl ? { rejectUnauthorized: true } : false,
  max: env.DATABASE_POOL_MAX,
  idleTimeoutMillis: env.DATABASE_IDLE_TIMEOUT_MS,
  connectionTimeoutMillis: env.DATABASE_CONNECTION_TIMEOUT_MS,
  statement_timeout: env.DATABASE_STATEMENT_TIMEOUT_MS,
});
pool.on('error', err => require('../lib/logger').error({ err }, 'Unexpected PostgreSQL pool error'));
const db = drizzle(pool, { schema });

module.exports = { pool, db };
