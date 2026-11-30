/**
 * RETAILQ Frontend - Shared Constants
 * Role names come from the repo-wide shared definition
 * (shared/constants/roles.json) - the same file the backend reads - so the
 * two sides cannot drift. Vite is allowed to read it via server.fs.allow
 * in vite.config.js.
 */
import sharedRoles from '../../../shared/constants/roles.json';

export const ROLES = Object.freeze({ ...sharedRoles.ROLES });

export const ROLE_LABELS = {
  ADMIN: 'Administrator',
  MANAGER: 'Store Manager',
  CASHIER: 'Cashier',
};
