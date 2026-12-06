'use strict';

function getPublicErrorMessage(error, fallback = 'The request failed. Please try again.') {
  const status = Number(error?.status || error?.statusCode || 500);
  if (!Number.isInteger(status) || status < 400 || status >= 500) return fallback;
  return typeof error?.message === 'string' && error.message.trim()
    ? error.message
    : fallback;
}

module.exports = { getPublicErrorMessage };
