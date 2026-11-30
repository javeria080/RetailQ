/**
 * RETAILQ - Global Error Handling Middleware
 * MUST be registered LAST in app.js (after all routes).
 * Converts any thrown error (ApiError or unexpected) into a
 * consistent JSON response and logs it.
 */
const env = require('../config/env');
const logger = require('../config/logger');
const ApiError = require('../common/ApiError');

// 404 handler - for unmatched routes
const notFoundHandler = (req, res, next) => {
  next(ApiError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
};

// Central error formatter
// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, next) => {
  let error = err;

  // Convert Prisma known errors into ApiError
  if (error.code && error.code.startsWith('P')) {
    if (error.code === 'P2002') {
      const target = error.meta?.target;
      const fields = Array.isArray(target) ? target.join(', ') : target || 'unknown';
      error = ApiError.conflict(`Duplicate value for field(s): ${fields}`);
    } else if (error.code === 'P2003') {
      error = ApiError.badRequest('Referenced record does not exist or cannot be removed');
    } else if (error.code === 'P2025') {
      error = ApiError.notFound('Record not found');
    } else {
      error = ApiError.internal('Database error occurred');
    }
  }

  // Convert non-ApiError into a generic ApiError (unexpected/programmer errors)
  if (!(error instanceof ApiError)) {
    const statusCode = error.statusCode || 500;
    const message = error.message || 'Internal Server Error';
    error = new ApiError(statusCode, message, [], false, err.stack);
  }

  const response = {
    success: false,
    statusCode: error.statusCode,
    message: error.message,
    ...(error.errors?.length ? { errors: error.errors } : {}),
    ...(env.isDevelopment() ? { stack: error.stack } : {}),
  };

  if (error.statusCode >= 500) {
    logger.error(`${req.method} ${req.originalUrl} -> ${error.message}\n${error.stack}`);
  } else {
    logger.warn(`${req.method} ${req.originalUrl} -> ${error.statusCode} ${error.message}`);
  }

  res.status(error.statusCode).json(response);
};

module.exports = { notFoundHandler, errorHandler };
