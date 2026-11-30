/**
 * RETAILQ - Role-Based Access Control (RBAC) Middleware
 * Usage: authorize('ADMIN', 'MANAGER')
 */
const ApiError = require('../common/ApiError');

const authorize = (...allowedRoles) => (req, res, next) => {
  if (!req.user) {
    return next(ApiError.unauthorized('Authentication required'));
  }

  if (!allowedRoles.includes(req.user.role)) {
    return next(
      ApiError.forbidden(`Role '${req.user.role}' is not permitted to access this resource`)
    );
  }

  next();
};

module.exports = authorize;
