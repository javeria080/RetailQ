/**
 * RETAILQ - Server Bootstrap
 * Handles process-level concerns: DB connection, server start,
 * graceful shutdown, and uncaught error handling.
 */
const app = require('./app');
const env = require('./config/env');
const logger = require('./config/logger');
const { connectDB, disconnectDB } = require('./config/db');
const importService = require('./modules/imports/imports.service');
const videoService = require('./modules/videos/videos.service');

let server;

async function bootstrap() {
  await connectDB();

  // Imports run in-process: recover any that a previous crash/restart left
  // stuck at PENDING/PROCESSING, and keep checking periodically.
  importService.startStaleImportSweeper();
  // Sync in-progress CV video jobs automatically even if users leave /videos
  videoService.startVideoSyncSweeper();

  server = app.listen(env.PORT, () => {
    logger.info(`${env.APP_NAME} backend running in ${env.NODE_ENV} mode on port ${env.PORT}`);
    logger.info(`API base URL: http://localhost:${env.PORT}${env.API_PREFIX}`);
  });
}

bootstrap().catch((err) => {
  logger.error(`Failed to start server: ${err.message}`);
  process.exit(1);
});

// ---- Graceful Shutdown ----
const shutdown = async (signal) => {
  logger.info(`${signal} received. Shutting down gracefully...`);
  importService.stopStaleImportSweeper();
  videoService.stopVideoSyncSweeper();
  if (server) {
    server.close(async () => {
      await disconnectDB();
      logger.info('Process terminated');
      process.exit(0);
    });
  } else {
    process.exit(0);
  }
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

process.on('unhandledRejection', (reason) => {
  logger.error(`Unhandled Rejection: ${reason}`);
  throw reason;
});

process.on('uncaughtException', (err) => {
  logger.error(`Uncaught Exception: ${err.message}\n${err.stack}`);
  process.exit(1);
});
