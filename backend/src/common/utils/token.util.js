/**
 * RETAILQ - Opaque Token Utility
 * Generates cryptographically secure random tokens (e.g. for password
 * reset links) and hashes them with SHA-256 before persisting, so the
 * raw token only ever exists in the email link, never in the database.
 */
const crypto = require('crypto');

function generateOpaqueToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

module.exports = { generateOpaqueToken, hashToken };
