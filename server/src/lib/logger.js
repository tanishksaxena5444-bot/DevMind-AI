'use strict';

const pino = require('pino');

// Axios errors can carry request configuration, including bearer credentials.
// Redact common header/config locations as well as application auth fields.
const redact = [
  'req.headers.authorization',
  'err.config.headers.authorization',
  'err.config.headers.Authorization',
  'err.response.config.headers.authorization',
  'err.response.config.headers.Authorization',
  'config.headers.authorization',
  'config.headers.Authorization',
  'headers.authorization',
  'headers.Authorization',
  'password',
  'token',
  'apiKey',
  'api_key',
  'access_token',
  'refresh_token',
];

module.exports = pino({
  level: process.env.LOG_LEVEL || 'info',
  base: { service: 'devmind-api' },
  timestamp: pino.stdTimeFunctions.isoTime,
  redact,
});
