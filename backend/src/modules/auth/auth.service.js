/**
 * RETAILQ - Auth Service
 * Contains ALL business logic for authentication. Controllers call
 * this layer; this layer calls the repository. No Prisma calls here.
 */
const crypto = require('crypto');
const ApiError = require('../../common/ApiError');
const { hashPassword, comparePassword } = require('../../common/utils/password.util');
const {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
} = require('../../common/utils/jwt.util');
const { generateOpaqueToken, hashToken } = require('../../common/utils/token.util');
const { sendPasswordResetEmail } = require('../../common/utils/mailer.util');
const env = require('../../config/env');
const logger = require('../../config/logger');
const authRepository = require('./auth.repository');
const rbacRepository = require('./rbac.repository');
const { toUserDTO } = require('./auth.dto');

function msFromExpiresIn(expiresIn) {
  const unit = expiresIn.slice(-1);
  const value = parseInt(expiresIn.slice(0, -1), 10);
  const multipliers = { s: 1000, m: 60000, h: 3600000, d: 86400000 };
  return value * (multipliers[unit] || 60000);
}

class AuthService {
  async register({ fullName, email, phone, password, role }, actorRole) {
    const existingUser = await authRepository.findUserByEmail(email);
    if (existingUser) {
      throw ApiError.conflict('An account with this email already exists');
    }

    // Only an existing ADMIN may assign elevated roles; public
    // self-registration (actorRole undefined) always defaults to CASHIER.
    let assignedRole = 'CASHIER';
    if (role && actorRole === 'ADMIN') {
      assignedRole = role;
    }

    const passwordHash = await hashPassword(password);

    const user = await authRepository.createUser({
      fullName,
      email,
      phone,
      passwordHash,
      role: assignedRole,
    });

    return toUserDTO(user);
  }

  async login({ email, password }, meta = {}) {
    const user = await authRepository.findUserByEmail(email);

    if (!user) {
      throw ApiError.unauthorized('Invalid email or password');
    }

    if (user.status !== 'ACTIVE') {
      throw ApiError.forbidden('Your account is not active. Contact the administrator.');
    }

    const isPasswordValid = await comparePassword(password, user.passwordHash);
    if (!isPasswordValid) {
      throw ApiError.unauthorized('Invalid email or password');
    }

    const tokens = await this.issueTokens(user, meta);
    await authRepository.updateLastLogin(user.id);

    await authRepository.createAuditLog({
      userId: user.id,
      action: 'LOGIN',
      entity: 'User',
      entityId: user.id,
      ipAddress: meta.ipAddress,
    });

    return { user: toUserDTO(user), ...tokens };
  }

  async issueTokens(user, meta = {}) {
    const payload = { sub: user.id, role: user.role };

    const accessToken = generateAccessToken(payload);
    const refreshTokenValue = generateRefreshToken({ sub: user.id });

    const expiresAt = new Date(Date.now() + msFromExpiresIn(env.JWT_REFRESH_EXPIRES_IN));

    await authRepository.createRefreshToken({
      token: refreshTokenValue,
      userId: user.id,
      userAgent: meta.userAgent,
      ipAddress: meta.ipAddress,
      expiresAt,
    });

    return { accessToken, refreshToken: refreshTokenValue };
  }

  async refreshAccessToken(refreshTokenValue) {
    if (!refreshTokenValue) {
      throw ApiError.unauthorized('Refresh token is required');
    }

    let decoded;
    try {
      decoded = verifyRefreshToken(refreshTokenValue);
    } catch (err) {
      throw ApiError.unauthorized('Invalid or expired refresh token');
    }

    const storedToken = await authRepository.findRefreshToken(refreshTokenValue);

    if (!storedToken || storedToken.isRevoked || storedToken.expiresAt < new Date()) {
      throw ApiError.unauthorized('Refresh token is invalid or has been revoked');
    }

    const user = await authRepository.findUserById(decoded.sub);
    if (!user || user.status !== 'ACTIVE') {
      throw ApiError.unauthorized('User is not eligible for token refresh');
    }

    const accessToken = generateAccessToken({ sub: user.id, role: user.role });

    return { accessToken, user: toUserDTO(user) };
  }

  async logout(refreshTokenValue) {
    if (!refreshTokenValue) return;
    const storedToken = await authRepository.findRefreshToken(refreshTokenValue);
    if (storedToken && !storedToken.isRevoked) {
      await authRepository.revokeRefreshToken(refreshTokenValue);
    }
  }

  async logoutAllDevices(userId) {
    await authRepository.revokeAllUserRefreshTokens(userId);
  }

  async changePassword(userId, { currentPassword, newPassword }) {
    const user = await authRepository.findUserById(userId);
    if (!user) {
      throw ApiError.notFound('User not found');
    }

    const isValid = await comparePassword(currentPassword, user.passwordHash);
    if (!isValid) {
      throw ApiError.badRequest('Current password is incorrect');
    }

    const passwordHash = await hashPassword(newPassword);
    await authRepository.updateUser(userId, { passwordHash });
    await authRepository.revokeAllUserRefreshTokens(userId);

    return true;
  }

  async getProfile(userId) {
    const user = await authRepository.findUserById(userId);
    if (!user) {
      throw ApiError.notFound('User not found');
    }
    return toUserDTO(user);
  }

  /**
   * Returns the granular permission codes granted to a role, so the
   * frontend can conditionally render UI (e.g. hide "Create User"
   * buttons for roles without 'users:create').
   */
  async getPermissionsForRole(role) {
    return rbacRepository.getPermissionCodesForRole(role);
  }

  generateOpaqueToken() {
    return crypto.randomBytes(32).toString('hex');
  }

  /**
   * Forgot Password: generates a single-use, time-limited reset token
   * and emails a reset link to the user.
   * Security note: always responds with a generic success message
   * regardless of whether the email exists, to avoid user enumeration.
   */
  async forgotPassword({ email }, meta = {}) {
    const user = await authRepository.findUserByEmail(email);

    // Do not reveal whether the account exists.
    if (!user || user.status !== 'ACTIVE') {
      logger.warn(`Password reset requested for unknown/inactive email: ${email}`);
      return true;
    }

    // Invalidate any previously issued, still-active reset tokens.
    await authRepository.invalidateActiveResetTokensForUser(user.id);

    const rawToken = generateOpaqueToken();
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + env.PASSWORD_RESET_TOKEN_EXPIRES_IN_MIN * 60 * 1000);

    await authRepository.createPasswordResetToken({
      userId: user.id,
      tokenHash,
      expiresAt,
      ipAddress: meta.ipAddress,
    });

    const resetUrl = `${env.FRONTEND_RESET_PASSWORD_URL}?token=${rawToken}`;

    await sendPasswordResetEmail(user.email, resetUrl);

    await authRepository.createAuditLog({
      userId: user.id,
      action: 'FORGOT_PASSWORD_REQUESTED',
      entity: 'User',
      entityId: user.id,
      ipAddress: meta.ipAddress,
    });

    return true;
  }

  /**
   * Reset Password: validates the raw token from the reset link,
   * updates the password, marks the token used, and revokes all
   * existing refresh tokens (forces re-login on every device).
   */
  async resetPassword({ token, newPassword }, meta = {}) {
    if (!token) {
      throw ApiError.badRequest('Reset token is required');
    }

    const tokenHash = hashToken(token);
    const resetToken = await authRepository.findPasswordResetTokenByHash(tokenHash);

    if (!resetToken || resetToken.used || resetToken.expiresAt < new Date()) {
      throw ApiError.badRequest('This password reset link is invalid or has expired');
    }

    const user = await authRepository.findUserById(resetToken.userId);
    if (!user || user.status !== 'ACTIVE') {
      throw ApiError.badRequest('This password reset link is invalid or has expired');
    }

    const passwordHash = await hashPassword(newPassword);

    await authRepository.updateUser(user.id, { passwordHash });
    await authRepository.markPasswordResetTokenUsed(resetToken.id);
    await authRepository.revokeAllUserRefreshTokens(user.id);

    await authRepository.createAuditLog({
      userId: user.id,
      action: 'PASSWORD_RESET_COMPLETED',
      entity: 'User',
      entityId: user.id,
      ipAddress: meta.ipAddress,
    });

    return true;
  }
}

module.exports = new AuthService();
