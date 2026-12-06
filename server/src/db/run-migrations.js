const { migrate } = require('./migrate');
const { pool } = require('./index');
const logger = require('../lib/logger');

migrate()
  .then(() => logger.info('Database is up to date'))
  .catch(error => {
    logger.fatal({ err: error }, 'Database migration failed');
    process.exitCode = 1;
  })
  .finally(() => pool.end());
