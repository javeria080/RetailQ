/**
 * RETAILQ - Rate Limiting Middleware
 * Protects auth & public endpoints from brute-force / abuse.
 */
const rateLimit = require('express-rate-limit');
const env = require('../config/env');

const globalLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.isDevelopment() ? Math.max(env.RATE_LIMIT_MAX_REQUESTS, 1000) : env.RATE_LIMIT_MAX_REQUESTS,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    statusCode: 429,
    message: 'Too many requests, please try again later.',
  },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    statusCode: 429,
    message: 'Too many login attempts. Please try again after 15 minutes.',
  },
});

// Stricter limiter for the forgot-password endpoint to prevent it being
// used as an email-bombing / user-enumeration vector.
const passwordResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    statusCode: 429,
    message: 'Too many password reset requests. Please try again after 15 minutes.',
  },
});

module.exports = { globalLimiter, authLimiter, passwordResetLimiter };
