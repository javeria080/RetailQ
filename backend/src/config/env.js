/**
 * RETAILQ - Centralized Environment Configuration
 * All environment variables MUST be read through this module.
 * Never use process.env directly elsewhere in the codebase.
 */
require('dotenv').config();
const path = require('path');

function required(key, fallback = undefined) {
  const value = process.env[key] ?? fallback;
  if (value === undefined) {
    // eslint-disable-next-line no-console
    console.warn(`[config] Missing environment variable: ${key}`);
  }
  return value;
}

/**
 * Built-in development fallbacks for the three signing secrets. They are
 * public (they live in this file), so anyone could forge tokens/cookies
 * against a production deployment that still uses them.
 */
const DEV_SECRET_DEFAULTS = Object.freeze({
  JWT_ACCESS_SECRET: 'dev_access_secret',
  JWT_REFRESH_SECRET: 'dev_refresh_secret',
  COOKIE_SECRET: 'dev_cookie_secret',
});

/** Also rejects the placeholder values shipped in .env.example. */
const KNOWN_PLACEHOLDER_SECRETS = Object.freeze([
  'change_this_access_secret_in_production',
  'change_this_refresh_secret_in_production',
  'change_this_cookie_secret_in_production',
  'change_this_camera_encryption_key_in_production',
  'dev_camera_encryption_key',
]);

/**
 * In production, refuse to boot when any signing secret is unset, blank,
 * still equal to its built-in dev default, or still a .env.example
 * placeholder. Exported (and pure) so it can be unit-tested.
 *
 * @param {{ NODE_ENV?: string } & Record<string, string | undefined>} config
 * @throws {Error} listing every offending variable
 */
function assertProductionSecrets(config) {
  if (config.NODE_ENV !== 'production') return;

  const offenders = Object.entries(DEV_SECRET_DEFAULTS)
    .filter(([key, devDefault]) => {
      const value = config[key];
      const unset = value === undefined || String(value).trim() === '';
      return unset || value === devDefault || KNOWN_PLACEHOLDER_SECRETS.includes(value);
    })
    .map(([key]) => key);

  const camKey = config.CAMERA_ENCRYPTION_KEY;
  if (camKey !== undefined && String(camKey).trim() !== '' && KNOWN_PLACEHOLDER_SECRETS.includes(camKey)) {
    offenders.push('CAMERA_ENCRYPTION_KEY');
  } else if (!camKey || String(camKey).trim() === '') {
    // eslint-disable-next-line no-console
    console.warn('[config] CAMERA_ENCRYPTION_KEY is not set; falling back to COOKIE_SECRET for camera password encryption.');
  }

  if (offenders.length) {
    throw new Error(
      `[config] Refusing to start in production: ${offenders.join(', ')} ` +
        'must be set to strong, unique secrets (unset, dev-default, or placeholder values are not allowed).'
    );
  }
}

const env = {
  NODE_ENV: required('NODE_ENV', 'development'),
  PORT: Number(required('PORT', 5000)),
  API_PREFIX: required('API_PREFIX', '/api/v1'),
  APP_NAME: required('APP_NAME', 'RETAILQ'),

  DATABASE_URL: required('DATABASE_URL'),

  JWT_ACCESS_SECRET: required('JWT_ACCESS_SECRET', 'dev_access_secret'),
  JWT_REFRESH_SECRET: required('JWT_REFRESH_SECRET', 'dev_refresh_secret'),
  JWT_ACCESS_EXPIRES_IN: required('JWT_ACCESS_EXPIRES_IN', '15m'),
  JWT_REFRESH_EXPIRES_IN: required('JWT_REFRESH_EXPIRES_IN', '7d'),

  BCRYPT_SALT_ROUNDS: Number(required('BCRYPT_SALT_ROUNDS', 10)),

  CORS_ORIGIN: required('CORS_ORIGIN', 'http://localhost:5173'),

  RATE_LIMIT_WINDOW_MS: Number(required('RATE_LIMIT_WINDOW_MS', 900000)),
  RATE_LIMIT_MAX_REQUESTS: Number(required('RATE_LIMIT_MAX_REQUESTS', 200)),

  LOG_LEVEL: required('LOG_LEVEL', 'info'),
  STORE_TIMEZONE: required('STORE_TIMEZONE', 'UTC'),

  COOKIE_SECRET: required('COOKIE_SECRET', 'dev_cookie_secret'),

  PASSWORD_RESET_TOKEN_EXPIRES_IN_MIN: Number(
    required('PASSWORD_RESET_TOKEN_EXPIRES_IN_MIN', 30)
  ),
  FRONTEND_RESET_PASSWORD_URL: required(
    'FRONTEND_RESET_PASSWORD_URL',
    'http://localhost:5173/reset-password'
  ),

  MAIL_FROM: required('MAIL_FROM', 'RETAILQ <no-reply@retailq.com>'),
  SMTP_HOST: required('SMTP_HOST', ''),
  SMTP_PORT: Number(required('SMTP_PORT', 587)),
  SMTP_SECURE: required('SMTP_SECURE', 'false') === 'true',
  SMTP_USER: required('SMTP_USER', ''),
  SMTP_PASSWORD: required('SMTP_PASSWORD', ''),

  AI_SERVICE_BASE_URL: required('AI_SERVICE_BASE_URL', 'http://localhost:8001'),
  AI_SERVICE_API_KEY: required('AI_SERVICE_API_KEY', ''),

  CV_SERVICE_BASE_URL: required('CV_SERVICE_BASE_URL', 'http://localhost:8002'),
  CV_SERVICE_API_KEY: required('CV_SERVICE_API_KEY', ''),

  // Encryption key for saved CCTV camera passwords (AES-256-GCM)
  CAMERA_ENCRYPTION_KEY: required('CAMERA_ENCRYPTION_KEY', ''),

  // Where generated/uploaded report files and product images are written.
  // Point both at a persistent volume (e.g. /data/reports, /data/product-images) in production.
  REPORTS_STORAGE_DIR: required('REPORTS_STORAGE_DIR', path.resolve(__dirname, '../../storage/reports')),
  PRODUCT_IMAGES_STORAGE_DIR: required(
    'PRODUCT_IMAGES_STORAGE_DIR',
    path.resolve(__dirname, '../../storage/product-images')
  ),

  // Import Center crash recovery: an import still PENDING/PROCESSING after
  // this many minutes (and not running in this process) is marked FAILED.
  IMPORT_STALE_AFTER_MINUTES: Number(required('IMPORT_STALE_AFTER_MINUTES', 30)),

  isProduction: () => env.NODE_ENV === 'production',
  isDevelopment: () => env.NODE_ENV === 'development',
  isTest: () => env.NODE_ENV === 'test',
};

assertProductionSecrets(env);

module.exports = env;
module.exports.assertProductionSecrets = assertProductionSecrets;
