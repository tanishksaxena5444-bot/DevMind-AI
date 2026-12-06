const logger = require('../lib/logger');

module.exports = (err, req, res, next) => {
  logger.error({ err, requestId: req.requestId, method: req.method, path: req.path }, 'Request failed');
  if (res.headersSent) return next(err);
  const rawStatus = err.status || err.statusCode || 500;
  const status = Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus <= 599 ? rawStatus : 500;
  res.status(status).json({
    success: false,
    message: status >= 500 ? 'An unexpected server error occurred.' : err.message || 'Request failed.',
    requestId: req.requestId,
  });
};
