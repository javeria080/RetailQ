/**
 * RETAILQ - Production Startup Entrypoint
 * Waits for MySQL readiness (useful on simultaneous container boot),
 * applies pending Prisma migrations, runs the idempotent seeder, and
 * launches the Express API server.
 */
const { execFileSync } = require('child_process');
const path = require('path');

const backendRoot = path.resolve(__dirname, '..');
const prismaBin = path.join(
  backendRoot,
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'prisma.cmd' : 'prisma'
);
const nodeBin = process.execPath;

const MAX_MIGRATE_ATTEMPTS = 15;
const RETRY_DELAY_MS = 4000;

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function runMigrationsWithRetry() {
  for (let attempt = 1; attempt <= MAX_MIGRATE_ATTEMPTS; attempt += 1) {
    try {
      // eslint-disable-next-line no-console
      console.log(`[start-prod] Applying Prisma migrations (attempt ${attempt}/${MAX_MIGRATE_ATTEMPTS})...`);
      execFileSync(prismaBin, ['migrate', 'deploy'], {
        cwd: backendRoot,
        stdio: 'inherit',
      });
      return;
    } catch (err) {
      if (attempt === MAX_MIGRATE_ATTEMPTS) {
        throw err;
      }
      // eslint-disable-next-line no-console
      console.warn(`[start-prod] Database not ready yet, retrying in ${RETRY_DELAY_MS / 1000}s...`);
      // eslint-disable-next-line no-await-in-loop
      await sleep(RETRY_DELAY_MS);
    }
  }
}

async function start() {
  await runMigrationsWithRetry();

  if (process.env.SKIP_AUTO_SEED !== 'true') {
    // eslint-disable-next-line no-console
    console.log('[start-prod] Running idempotent seed...');
    execFileSync(nodeBin, ['prisma/seed.js'], {
      cwd: backendRoot,
      stdio: 'inherit',
    });
  }

  // eslint-disable-next-line global-require
  require('../src/server');
}

start().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('[start-prod] Fatal startup error:', err.message);
  process.exit(1);
});
