/**
 * RETAILQ - Password Hashing Utility (bcrypt)
 */
const bcrypt = require('bcryptjs');
const env = require('../../config/env');

async function hashPassword(plainPassword) {
  return bcrypt.hash(plainPassword, env.BCRYPT_SALT_ROUNDS);
}

async function comparePassword(plainPassword, hash) {
  return bcrypt.compare(plainPassword, hash);
}

module.exports = { hashPassword, comparePassword };
