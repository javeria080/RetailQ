/**
 * RETAILQ - Prisma Client Singleton
 * Ensures a single PrismaClient instance across the app (prevents
 * connection pool exhaustion, especially with nodemon hot-reloads).
 */
const { PrismaClient } = require('@prisma/client');
const env = require('./env');
const logger = require('./logger');

const globalForPrisma = globalThis;

const prisma =
  globalForPrisma.prisma ||
  new PrismaClient({
    log: env.isDevelopment()
      ? [
          { emit: 'event', level: 'query' },
          { emit: 'event', level: 'warn' },
          { emit: 'event', level: 'error' },
        ]
      : [{ emit: 'event', level: 'error' }],
  });

if (env.isDevelopment()) {
  prisma.$on('query', (e) => {
    logger.debug(`[prisma:query] ${e.query} -- ${e.params} (${e.duration}ms)`);
  });
}

prisma.$on('error', (e) => {
  logger.error(`[prisma:error] ${e.message}`);
});

if (!env.isProduction()) {
  globalForPrisma.prisma = prisma;
}

async function connectDB() {
  try {
    await prisma.$connect();
    logger.info('MySQL database connected successfully via Prisma');
  } catch (error) {
    logger.error(`Database connection failed: ${error.message}`);
    process.exit(1);
  }
}

async function disconnectDB() {
  await prisma.$disconnect();
  logger.info('Database connection closed');
}

module.exports = { prisma, connectDB, disconnectDB };
