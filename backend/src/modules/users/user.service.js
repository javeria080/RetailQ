/**
 * RETAILQ - User Service
 * Business logic for admin-managed user accounts (Admin / Manager / Cashier).
 */
const ApiError = require('../../common/ApiError');
const { hashPassword } = require('../../common/utils/password.util');
const { getPagination, buildPaginationMeta } = require('../../common/utils/pagination.util');
const userRepository = require('./user.repository');
const authRepository = require('../auth/auth.repository');
const { toUserDTO } = require('../auth/auth.dto');

class UserService {
  async listUsers(query) {
    const { page, limit, skip, take } = getPagination(query);

    const where = {};
    if (query.role) where.role = query.role;
    if (query.status) where.status = query.status;
    if (query.search) {
      where.OR = [
        { fullName: { contains: query.search } },
        { email: { contains: query.search } },
      ];
    }

    const [users, total] = await Promise.all([
      userRepository.findMany({ where, skip, take, orderBy: { createdAt: 'desc' } }),
      userRepository.count(where),
    ]);

    return {
      users: users.map(toUserDTO),
      meta: buildPaginationMeta(total, page, limit),
    };
  }

  async getUserById(id) {
    const user = await userRepository.findById(id);
    if (!user) throw ApiError.notFound('User not found');
    return toUserDTO(user);
  }

  async createUser(data) {
    const existing = await userRepository.findByEmail(data.email);
    if (existing) throw ApiError.conflict('A user with this email already exists');

    const passwordHash = await hashPassword(data.password);
    const user = await userRepository.create({
      fullName: data.fullName,
      email: data.email,
      phone: data.phone,
      role: data.role,
      passwordHash,
    });

    return toUserDTO(user);
  }

  async updateUser(id, data, requesterId = null) {
    const existing = await userRepository.findById(id);
    if (!existing) throw ApiError.notFound('User not found');

    if (requesterId && id === requesterId) {
      if (data.role && data.role !== existing.role) {
        throw ApiError.badRequest('You cannot change your own role');
      }
      if (data.status && data.status !== 'ACTIVE') {
        throw ApiError.badRequest('You cannot deactivate or suspend your own account');
      }
    }

    const updated = await userRepository.update(id, data);

    // Revoke active sessions immediately when role changes or account leaves ACTIVE status.
    const roleChanged = data.role && data.role !== existing.role;
    const deactivated = data.status && data.status !== 'ACTIVE';
    if (roleChanged || deactivated) {
      await authRepository.revokeAllUserRefreshTokens(id);
    }

    return toUserDTO(updated);
  }

  async deleteUser(id, requesterId) {
    if (id === requesterId) {
      throw ApiError.badRequest('You cannot deactivate your own account');
    }

    const existing = await userRepository.findById(id);
    if (!existing) throw ApiError.notFound('User not found');

    await userRepository.softDelete(id);
    return true;
  }
}

module.exports = new UserService();
