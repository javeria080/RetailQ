/**
 * RETAILQ - Global Constants
 * Statuses and HTTP codes live here. ROLES come from the repo-wide shared
 * definition (shared/constants/roles.json) so backend and frontend can
 * never drift apart.
 */
const { ROLES } = require('../../../shared/constants/roles');

const USER_STATUS = Object.freeze({
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
  SUSPENDED: 'SUSPENDED',
});

const HTTP_STATUS = Object.freeze({
  OK: 200,
  CREATED: 201,
  ACCEPTED: 202,
  NO_CONTENT: 204,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  UNPROCESSABLE_ENTITY: 422,
  TOO_MANY_REQUESTS: 429,
  INTERNAL_SERVER_ERROR: 500,
  SERVICE_UNAVAILABLE: 503,
});

const COOKIE_NAMES = Object.freeze({
  REFRESH_TOKEN: 'retailq_refresh_token',
});

module.exports = { ROLES, USER_STATUS, HTTP_STATUS, COOKIE_NAMES };
