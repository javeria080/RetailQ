/**
 * RETAILQ - Shared Roles Tests
 * shared/constants/roles.json is the single source of truth for role names.
 * The backend must read it (not keep its own copy), and the Prisma enum -
 * the one place that cannot import it - must match.
 */
const fs = require('fs');
const path = require('path');
const shared = require('../../shared/constants/roles');
const sharedJson = require('../../shared/constants/roles.json');
const { ROLES } = require('../src/config/constants');

describe('shared roles', () => {
  it('backend ROLES is the shared definition', () => {
    expect(ROLES).toEqual(shared.ROLES);
    expect(ROLES).toEqual(sharedJson.ROLES);
  });

  it('is frozen so no module can mutate it', () => {
    expect(Object.isFrozen(shared.ROLES)).toBe(true);
    expect(Object.isFrozen(shared.ROLE_HIERARCHY)).toBe(true);
  });

  it('every role has a hierarchy rank, and ADMIN outranks MANAGER outranks CASHIER', () => {
    expect(Object.keys(shared.ROLE_HIERARCHY).sort()).toEqual(Object.keys(shared.ROLES).sort());
    expect(shared.ROLE_HIERARCHY.ADMIN).toBeGreaterThan(shared.ROLE_HIERARCHY.MANAGER);
    expect(shared.ROLE_HIERARCHY.MANAGER).toBeGreaterThan(shared.ROLE_HIERARCHY.CASHIER);
  });

  it('matches the Prisma UserRole enum exactly', () => {
    const schema = fs.readFileSync(path.join(__dirname, '../prisma/schema.prisma'), 'utf8');
    const block = schema.match(/enum UserRole\s*\{([^}]*)\}/);

    expect(block).toBeTruthy();
    const prismaRoles = block[1]
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('//'));

    expect(prismaRoles.sort()).toEqual(Object.values(shared.ROLES).sort());
  });
});
