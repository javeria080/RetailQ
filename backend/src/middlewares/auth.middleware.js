/**
 * RETAILQ - Authentication Middleware
 * Verifies JWT access token from Authorization header (Bearer <token>)
 * and attaches the authenticated user's payload to req.user
 */
const asyncHandler = require('../common/asyncHandler');
const ApiError = require('../common/ApiError');
const { verifyAccessToken } = require('../common/utils/jwt.util');
const { prisma } = require('../config/db');

const authenticate = asyncHandler(async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw ApiError.unauthorized('Access token is missing');
  }

  const token = authHeader.split(' ')[1];

  let decoded;
  try {
    decoded = verifyAccessToken(token);
  } catch (err) {
    throw ApiError.unauthorized('Invalid or expired access token');
  }

  const user = await prisma.user.findUnique({
    where: { id: decoded.sub },
    select: {
      id: true,
      fullName: true,
      email: true,
      role: true,
      status: true,
    },
  });

  if (!user) {
    throw ApiError.unauthorized('User belonging to this token no longer exists');
  }

  if (user.status !== 'ACTIVE') {
    throw ApiError.forbidden('Your account is not active. Contact the administrator.');
  }

  req.user = user;
  next();
});

module.exports = authenticate;
