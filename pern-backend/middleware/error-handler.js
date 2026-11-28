/**
 * Global Error Handler Middleware
 * Produces a uniform { success, error: { code, message, details? }, path, timestamp }
 * response for every failed request, maps body-parser/HTTP errors to sensible
 * status codes, and never leaks stack traces in production.
 */

const logger = require('../utils/logger');

function buildErrorPayload(err, statusCode = 500) {
  const isProd = process.env.NODE_ENV === 'production';
  const message = (isProd && statusCode === 500)
    ? 'Internal server error'
    : (err?.message || 'Internal server error');
  return {
    code: err?.code || 'INTERNAL_ERROR',
    message,
    ...(err?.details && { details: err.details }),
  };
}

/**
 * sendError — sanitized error response for routes that catch their own errors.
 * Uses the same { success, error: { code, message }, path, timestamp } shape
 * as the global error handler.
 */
function sendError(res, err, statusCode = 500) {
  if (statusCode >= 500) {
    logger.sampleError(err?.message || 'Internal server error', '[Error Handler]', { error: err && err.message, stack: err && err.stack, path: res.req?.path });
  } else {
    logger.warn('[Error Handler]', { error: err && err.message, status: statusCode });
  }
  res.status(statusCode).json({
    success: false,
    error: buildErrorPayload(err, statusCode),
    path: res.req?.path || '',
    timestamp: new Date().toISOString(),
  });
}

function errorHandler(err, req, res, _next) {
  // Body parser / malformed JSON → 400
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed request body (invalid JSON)',
      },
      path: req.path,
      timestamp: new Date().toISOString(),
    });
  }

  const status = err.statusCode || err.status || 500;

  if (status >= 500) {
    logger.sampleError(err?.message || 'Internal server error', '[Error Handler]', { error: err.message, stack: err.stack, path: req.path });
  } else {
    logger.warn('[Error Handler]', { error: err.message, path: req.path, status });
  }

  res.status(status).json({
    success: false,
    error: buildErrorPayload(err, status),
    path: req.path,
    timestamp: new Date().toISOString(),
  });
}

module.exports = errorHandler;
module.exports.sendError = sendError;
module.exports.errorHandler = errorHandler;
