/**
 * RETAILQ - Request Validation Middleware (Zod)
 * Usage: validate(schema) where schema = { body, params, query }
 */
const ApiError = require('../common/ApiError');

const validate = (schema) => (req, res, next) => {
  const result = {};

  try {
    if (schema.body) result.body = schema.body.parse(req.body);
    if (schema.params) result.params = schema.params.parse(req.params);
    if (schema.query) result.query = schema.query.parse(req.query);
  } catch (err) {
    const errors =
      err.errors?.map((e) => ({
        field: e.path.join('.'),
        message: e.message,
      })) || [{ message: err.message }];

    return next(ApiError.badRequest('Validation failed', errors));
  }

  if (result.body) req.body = result.body;
  if (result.params) req.params = result.params;
  if (result.query) req.query = result.query;

  next();
};

module.exports = validate;
