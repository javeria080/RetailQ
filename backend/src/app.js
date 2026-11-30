/**
 * RETAILQ - Express Application Configuration
 * Registers global middleware, routes, and error handlers.
 * server.js is responsible for actually starting the HTTP server.
 */
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const morgan = require('morgan');

const env = require('./config/env');
const logger = require('./config/logger');
const { globalLimiter } = require('./middlewares/rateLimiter.middleware');
const { notFoundHandler, errorHandler } = require('./middlewares/error.middleware');
const apiRouter = require('./routes/index');

const app = express();
app.set('trust proxy', 1);

const allowedOrigins = String(env.CORS_ORIGIN || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

// ---- Security & Core Middleware ----
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
    exposedHeaders: [
      'Content-Disposition',
      'X-Demo-Batch-Id',
      'X-Demo-Row-Count',
      'X-Demo-Start-Date',
      'X-Demo-End-Date',
    ],
  })
);
app.use(compression());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser(env.COOKIE_SECRET));

// ---- Request Logging ----
const morganStream = {
  write: (message) => logger.http ? logger.http(message.trim()) : logger.info(message.trim()),
};
app.use(morgan(env.isDevelopment() ? 'dev' : 'combined', { stream: morganStream }));

// ---- Rate Limiting (global) ----
app.use(env.API_PREFIX, globalLimiter);

// ---- Root Route ----
app.get('/', (req, res) => {
  res.status(200).json({
    success: true,
    message: `${env.APP_NAME} API is running`,
    version: '1.0.0',
    environment: env.NODE_ENV,
  });
});

// ---- API Routes ----
app.use(env.API_PREFIX, apiRouter);

// ---- 404 + Global Error Handler (MUST be last) ----
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
