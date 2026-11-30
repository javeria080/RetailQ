/**
 * RETAILQ - User Repository
 * Repository Pattern: all direct Prisma access for user management.
 */
const { prisma } = require('../../config/db');

class UserRepository {
  async findMany({ where, skip, take, orderBy }) {
    return prisma.user.findMany({ where, skip, take, orderBy });
  }

  async count(where) {
    return prisma.user.count({ where });
  }

  async findById(id) {
    return prisma.user.findUnique({ where: { id } });
  }

  async findByEmail(email) {
    return prisma.user.findUnique({ where: { email } });
  }

  async create(data) {
    return prisma.user.create({ data });
  }

  async update(id, data) {
    return prisma.user.update({ where: { id }, data });
  }

  async softDelete(id) {
    return prisma.user.update({ where: { id }, data: { status: 'INACTIVE' } });
  }

  async hardDelete(id) {
    return prisma.user.delete({ where: { id } });
  }
}

module.exports = new UserRepository();
