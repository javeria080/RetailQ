/**
 * RETAILQ - Camera Credential Encryption & URL Redaction Utilities
 * Encrypts camera passwords at rest using AES-256-GCM and masks credentials
 * in stream URLs so secrets are never returned in API responses or logs.
 */
const crypto = require('crypto');
const env = require('../../config/env');

const PREFIX = 'v1:';

function deriveKey() {
  const rawSecret = env.CAMERA_ENCRYPTION_KEY || `${env.COOKIE_SECRET}:retailq-camera-secret`;
  return crypto.createHash('sha256').update(rawSecret).digest();
}

function encryptSecret(plainText) {
  if (plainText === undefined || plainText === null) return null;
  const raw = String(plainText);
  if (!raw) return null;

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey(), iv);
  const encrypted = Buffer.concat([cipher.update(raw, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

function decryptSecret(encoded) {
  if (!encoded || typeof encoded !== 'string' || !encoded.startsWith(PREFIX)) return null;
  const parts = encoded.slice(PREFIX.length).split(':');
  if (parts.length !== 3) return null;
  try {
    const [ivHex, tagHex, dataHex] = parts;
    const decipher = crypto.createDecipheriv('aes-256-gcm', deriveKey(), Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

function redactStreamUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  if (/^\d+$/.test(raw)) return raw;
  try {
    const parsed = new URL(raw);
    if (parsed.username || parsed.password) {
      parsed.username = '***';
      parsed.password = '***';
      return parsed.toString();
    }
    return raw;
  } catch {
    return raw.replace(/:\/\/[^/@]+@/, '://***:***@');
  }
}

function sanitizeCamera(camera) {
  if (!camera) return null;
  const { passwordEncrypted, ...rest } = camera;
  return {
    ...rest,
    streamUrl: redactStreamUrl(rest.streamUrl),
    hasPassword: Boolean(passwordEncrypted),
  };
}

module.exports = {
  encryptSecret,
  decryptSecret,
  redactStreamUrl,
  sanitizeCamera,
};
