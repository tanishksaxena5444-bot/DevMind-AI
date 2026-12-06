const app = require('./app');
const env = require('./config/env');
const { pool } = require('./db');
const logger = require('./lib/logger');
const { migrate } = require('./db/migrate');
const { enqueueIndex } = require('./services/indexing/queue');
const { parseGithubUrl } = require('./services/github/parseUrl');
const { createGracefulShutdown } = require('./lib/graceful-shutdown');

async function recoverUnindexedRepositories() {
  const result = await pool.query(
    `SELECT r.id, r.github_url, r.owner_id
       FROM repositories r
      WHERE r.indexing_status='pending'
         OR (r.indexing_status='ready' AND NOT EXISTS (
              SELECT 1 FROM code_chunks c WHERE c.repository_id=r.id
            ))
      ORDER BY r.created_at ASC LIMIT 100`
  );
  for (const repository of result.rows) {
    try {
      const [githubOwner, githubRepo] = parseGithubUrl(repository.github_url);
      await enqueueIndex({ repositoryId: repository.id, ownerId: repository.owner_id, githubOwner, githubRepo });
      logger.info({ repositoryId: repository.id }, 'Queued repository indexing recovery');
    } catch (error) {
      logger.error({ repositoryId: repository.id, err: error }, 'Could not queue repository recovery');
    }
  }
}

async function start() {
  await migrate();
  const server = app.listen(env.PORT, () => {
    logger.info({ port: env.PORT }, 'DevMind API listening');
    recoverUnindexedRepositories().catch(error => logger.error({ err: error }, 'Repository recovery scan failed'));
  });
  const shutdown = createGracefulShutdown({
    server,
    pool,
    logger,
    onShutdown: () => { app.locals.isShuttingDown = true; },
    timeoutMs: 10000,
  });
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
  return server;
}

if (require.main === module) {
  start().catch(error => {
    logger.fatal({ err: error }, 'Server startup failed');
    process.exit(1);
  });
}

module.exports = { start, recoverUnindexedRepositories };
