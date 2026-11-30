/**
 * RETAILQ - RBAC Repository
 * Repository Pattern: all direct Prisma access for the Role /
 * Permission / RolePermission catalog used by permission.middleware.js.
 */
const { prisma } = require('../../config/db');

class RbacRepository {
  /**
   * Returns the list of permission codes granted to a given role name
   * (e.g. 'ADMIN', 'MANAGER', 'CASHIER').
   */
  async getPermissionCodesForRole(roleName) {
    const role = await prisma.role.findUnique({
      where: { name: roleName },
      include: { permissions: { include: { permission: true } } },
    });

    if (!role) return [];

    return role.permissions.map((rp) => rp.permission.code);
  }

  async listRoles() {
    return prisma.role.findMany({
      include: { permissions: { include: { permission: true } } },
    });
  }

  async listPermissions() {
    return prisma.permission.findMany();
  }
}

module.exports = new RbacRepository();
