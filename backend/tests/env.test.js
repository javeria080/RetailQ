/**
 * RETAILQ - Environment Guard Tests
 * In production the server must refuse to boot with missing, default, or
 * placeholder signing secrets.
 */
const { assertProductionSecrets } = require('../src/config/env');

const STRONG = {
  JWT_ACCESS_SECRET: 'a'.repeat(48),
  JWT_REFRESH_SECRET: 'b'.repeat(48),
  COOKIE_SECRET: 'c'.repeat(48),
};

describe('assertProductionSecrets', () => {
  it('accepts strong, distinct secrets in production', () => {
    expect(() => assertProductionSecrets({ NODE_ENV: 'production', ...STRONG })).not.toThrow();
  });

  it.each(['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'COOKIE_SECRET'])('throws in production when %s is unset', (key) => {
    const config = { NODE_ENV: 'production', ...STRONG, [key]: undefined };
    expect(() => assertProductionSecrets(config)).toThrow(key);
  });

  it('throws when a secret is blank', () => {
    expect(() => assertProductionSecrets({ NODE_ENV: 'production', ...STRONG, COOKIE_SECRET: '   ' })).toThrow('COOKIE_SECRET');
  });

  it('throws when a secret still equals its built-in dev default', () => {
    const config = {
      NODE_ENV: 'production',
      JWT_ACCESS_SECRET: 'dev_access_secret',
      JWT_REFRESH_SECRET: 'dev_refresh_secret',
      COOKIE_SECRET: 'dev_cookie_secret',
    };
    expect(() => assertProductionSecrets(config)).toThrow('JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, COOKIE_SECRET');
  });

  it('throws when a secret is still the .env.example placeholder', () => {
    const config = { NODE_ENV: 'production', ...STRONG, JWT_REFRESH_SECRET: 'change_this_refresh_secret_in_production' };
    expect(() => assertProductionSecrets(config)).toThrow('JWT_REFRESH_SECRET');
  });

  it('throws when CAMERA_ENCRYPTION_KEY uses a placeholder value in production', () => {
    const config = {
      NODE_ENV: 'production',
      ...STRONG,
      CAMERA_ENCRYPTION_KEY: 'change_this_camera_encryption_key_in_production',
    };
    expect(() => assertProductionSecrets(config)).toThrow('CAMERA_ENCRYPTION_KEY');
  });

  it('lists only the offending variables', () => {
    const config = { NODE_ENV: 'production', ...STRONG, JWT_ACCESS_SECRET: 'dev_access_secret' };
    let message = '';
    try {
      assertProductionSecrets(config);
    } catch (err) {
      message = err.message;
    }
    expect(message).toContain('JWT_ACCESS_SECRET');
    expect(message).not.toContain('COOKIE_SECRET');
  });

  it.each(['development', 'test'])('does nothing outside production (%s)', (nodeEnv) => {
    expect(() => assertProductionSecrets({ NODE_ENV: nodeEnv, JWT_ACCESS_SECRET: 'dev_access_secret' })).not.toThrow();
  });
});
