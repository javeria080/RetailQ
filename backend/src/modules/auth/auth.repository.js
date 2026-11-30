/**
 * RETAILQ - Auth Repository
 * Repository Pattern: ALL direct Prisma/database calls for auth-related
 * data live here. Services must never call `prisma` directly - they
 * call the repository instead. This keeps data-access logic isolated
 * and swappable (e.g. if the ORM ever changes).
 */
const { prisma } = require('../../config/db');

class AuthRepository {
  async findUserByEmail(email) {
    return prisma.user.findUnique({ where: { email } });
  }

  async findUserById(id) {
    return prisma.user.findUnique({ where: { id } });
  }

  async createUser(data) {
    return prisma.user.create({ data });
  }

  async updateUser(id, data) {
    return prisma.user.update({ where: { id }, data });
  }

  async updateLastLogin(id) {
    return prisma.user.update({
      where: { id },
      data: { lastLoginAt: new Date() },
    });
  }

  async createRefreshToken({ token, userId, userAgent, ipAddress, expiresAt }) {
    return prisma.refreshToken.create({
      data: { token, userId, userAgent, ipAddress, expiresAt },
    });
  }

  async findRefreshToken(token) {
    return prisma.refreshToken.findUnique({ where: { token } });
  }

  async revokeRefreshToken(token) {
    return prisma.refreshToken.update({
      where: { token },
      data: { isRevoked: true },
    });
  }

  async revokeAllUserRefreshTokens(userId) {
    return prisma.refreshToken.updateMany({
      where: { userId, isRevoked: false },
      data: { isRevoked: true },
    });
  }

  async createAuditLog({ userId, action, entity, entityId, metadata, ipAddress }) {
    return prisma.auditLog.create({
      data: { userId, action, entity, entityId, metadata, ipAddress },
    });
  }

  // ---- Password Reset Tokens (Forgot / Reset Password flow) ----

  async createPasswordResetToken({ userId, tokenHash, expiresAt, ipAddress }) {
    return prisma.passwordResetToken.create({
      data: { userId, tokenHash, expiresAt, ipAddress },
    });
  }

  async findPasswordResetTokenByHash(tokenHash) {
    return prisma.passwordResetToken.findUnique({ where: { tokenHash } });
  }

  async markPasswordResetTokenUsed(id) {
    return prisma.passwordResetToken.update({ where: { id }, data: { used: true } });
  }

  async invalidateActiveResetTokensForUser(userId) {
    return prisma.passwordResetToken.updateMany({
      where: { userId, used: false },
      data: { used: true },
    });
  }
}

module.exports = new AuthRepository();
