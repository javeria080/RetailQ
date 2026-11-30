/**
 * RETAILQ - Permission-Based Authorization Middleware
 * Granular RBAC layer built on top of the existing role-based
 * `authorize()` middleware (role.middleware.js). While `authorize()`
 * checks the coarse `req.user.role` string, `checkPermission()` checks
 * whether that role has been granted a specific permission code
 * (e.g. 'users:create') via the roles/permissions/role_permissions
 * tables.
 *
 * Usage: router.post('/', authenticate, checkPermission('users:create'), ...)
 *
 * A short-lived in-memory cache avoids hitting the database on every
 * single request for what is effectively static, rarely-changing data.
 */
const ApiError = require('../common/ApiError');
const rbacRepository = require('../modules/auth/rbac.repository');

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const permissionCache = new Map(); // roleName -> { codes: string[], expiresAt: number }

async function getPermissionsForRole(roleName) {
  const cached = permissionCache.get(roleName);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.codes;
  }

  const codes = await rbacRepository.getPermissionCodesForRole(roleName);
  permissionCache.set(roleName, { codes, expiresAt: Date.now() + CACHE_TTL_MS });
  return codes;
}

const checkPermission = (...requiredPermissions) => async (req, res, next) => {
  try {
    if (!req.user) {
      throw ApiError.unauthorized('Authentication required');
    }

    const grantedPermissions = await getPermissionsForRole(req.user.role);

    const hasAllPermissions = requiredPermissions.every((perm) =>
      grantedPermissions.includes(perm)
    );

    if (!hasAllPermissions) {
      throw ApiError.forbidden(
        `Missing required permission(s): ${requiredPermissions.join(', ')}`
      );
    }

    next();
  } catch (err) {
    next(err);
  }
};

module.exports = checkPermission;
