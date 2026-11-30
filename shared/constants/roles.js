/**
 * RETAILQ - Shared Role Constants (CommonJS entry point)
 *
 * The single source of truth for role names is `roles.json` next to this
 * file. Both apps import it directly:
 *   - backend  (CommonJS): require('../../../shared/constants/roles')
 *       -> backend/src/config/constants.js
 *   - frontend (Vite, ES modules): import ... from '../../../shared/constants/roles.json'
 *       -> frontend/src/utils/constants.js
 *
 * To add or rename a role, edit roles.json and the Prisma `UserRole` enum
 * (backend/prisma/schema.prisma) - the Prisma schema is the one place that
 * cannot import this file, so backend/tests/shared-roles.test.js fails if
 * the enum and roles.json ever disagree.
 */
const data = require('./roles.json');

const ROLES = Object.freeze({ ...data.ROLES });
const ROLE_HIERARCHY = Object.freeze({ ...data.ROLE_HIERARCHY });

module.exports = { ROLES, ROLE_HIERARCHY };
