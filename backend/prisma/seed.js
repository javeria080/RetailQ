/**
 * RETAILQ - Database Seeder
 * Creates default Roles + Permissions (RBAC catalog) and default
 * users for each role (Admin, Manager, Cashier).
 * Usage: npm run prisma:seed
 */
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const { RETAIL_PERMISSIONS, RETAIL_ROLE_PERMISSIONS } = require('./seeders/retail-permissions');
const { seedRetailData } = require('./seeders/retail-data.seed');

const prisma = new PrismaClient();

// Permission catalog. Codes follow the "resource:action" convention
// and are consumed by permission.middleware.js (checkPermission).
// RETAIL_PERMISSIONS (Core Retail Management module) is appended here
// rather than modifying this base list in place, so the original
// Auth & RBAC seed data stays easy to diff/review on its own.
const PERMISSIONS = [
  { code: 'users:create', description: 'Create system user accounts' },
  { code: 'users:read', description: 'View system user accounts' },
  { code: 'users:update', description: 'Update system user accounts' },
  { code: 'users:delete', description: 'Deactivate/delete system user accounts' },
  { code: 'dashboard:view', description: 'View the main dashboard' },
  { code: 'reports:view', description: 'View business reports' },
  { code: 'pos:operate', description: 'Operate the point-of-sale screen' },
  // Audit log viewer (GET /audit-logs): ADMIN only. ADMIN receives it via
  // `ROLE_PERMISSIONS.ADMIN` below (every code); MANAGER/CASHIER do not.
  { code: 'audit-logs:read', description: 'View audit logs' },
  ...RETAIL_PERMISSIONS,
];

// Maps each role to the permission codes it is granted.
const ROLE_PERMISSIONS = {
  ADMIN: [...PERMISSIONS.map((p) => p.code)], // Admin gets everything
  MANAGER: [
    'dashboard:view',
    'reports:view',
    'pos:operate',
    ...RETAIL_ROLE_PERMISSIONS.MANAGER,
  ],
  CASHIER: ['dashboard:view', 'pos:operate', ...RETAIL_ROLE_PERMISSIONS.CASHIER],
};

async function seedRolesAndPermissions() {
  // Roles (1:1 with the UserRole enum)
  const roleDescriptions = {
    ADMIN: 'Full system access, including user & role management',
    MANAGER: 'Operational access: inventory, sales, reports, AI insights',
    CASHIER: 'Minimal, POS-focused access (future-ready)',
  };

  const roleRecords = {};
  for (const roleName of Object.keys(roleDescriptions)) {
    const role = await prisma.role.upsert({
      where: { name: roleName },
      update: { description: roleDescriptions[roleName] },
      create: { name: roleName, description: roleDescriptions[roleName] },
    });
    roleRecords[roleName] = role;
    console.log(`Upserted role: ${roleName}`);
  }

  // Permissions
  const permissionRecords = {};
  for (const perm of PERMISSIONS) {
    const permission = await prisma.permission.upsert({
      where: { code: perm.code },
      update: { description: perm.description },
      create: perm,
    });
    permissionRecords[perm.code] = permission;
  }
  console.log(`Upserted ${PERMISSIONS.length} permissions`);

  // Role <-> Permission mappings
  for (const [roleName, codes] of Object.entries(ROLE_PERMISSIONS)) {
    for (const code of codes) {
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: {
            roleId: roleRecords[roleName].id,
            permissionId: permissionRecords[code].id,
          },
        },
        update: {},
        create: {
          roleId: roleRecords[roleName].id,
          permissionId: permissionRecords[code].id,
        },
      });
    }
    console.log(`Mapped ${codes.length} permissions to role: ${roleName}`);
  }
}

async function main() {
  await seedRolesAndPermissions();

  const saltRounds = Number(process.env.BCRYPT_SALT_ROUNDS) || 10;

  const defaultUsers = [
    {
      fullName: 'System Administrator',
      email: 'admin@retailq.com',
      phone: '03000000001',
      password: 'Admin@12345',
      role: 'ADMIN',
    },
    {
      fullName: 'Store Manager',
      email: 'manager@retailq.com',
      phone: '03000000002',
      password: 'Manager@12345',
      role: 'MANAGER',
    },
    {
      fullName: 'POS Cashier',
      email: 'cashier@retailq.com',
      phone: '03000000003',
      password: 'Cashier@12345',
      role: 'CASHIER',
    },
  ];

  const userIdByRole = {};

  for (const u of defaultUsers) {
    const passwordHash = await bcrypt.hash(u.password, saltRounds);
    const existing = await prisma.user.findUnique({ where: { email: u.email } });

    if (!existing) {
      const created = await prisma.user.create({
        data: {
          fullName: u.fullName,
          email: u.email,
          phone: u.phone,
          passwordHash,
          role: u.role,
          status: 'ACTIVE',
        },
      });
      userIdByRole[u.role] = created.id;
      console.log(`Seeded user: ${u.email} (${u.role})`);
    } else {
      userIdByRole[u.role] = existing.id;
      console.log(`User already exists, skipping: ${u.email}`);
    }
  }

  // ---- Core Retail Management Module: demo dataset ----
  // Only seed the (large, interconnected) retail dataset if it looks
  // like this hasn't run before, so re-running `npm run prisma:seed`
  // doesn't keep piling up duplicate categories/products/sales.
  const existingCategoryCount = await prisma.category.count();
  if (existingCategoryCount === 0) {
    await seedRetailData(prisma, {
      adminId: userIdByRole.ADMIN,
      managerId: userIdByRole.MANAGER,
      cashierId: userIdByRole.CASHIER,
    });
  } else {
    console.log('Core Retail Management demo data already present, skipping.');
  }
}

main()
  .catch((e) => {
    console.error('Seeding failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
