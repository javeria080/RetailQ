/**
 * RETAILQ - Async Handler Wrapper
 * Eliminates repetitive try/catch in controllers by forwarding
 * rejected promises to Express's error-handling middleware.
 */
const asyncHandler = (requestHandler) => (req, res, next) => {
  Promise.resolve(requestHandler(req, res, next)).catch(next);
};

module.exports = asyncHandler;
