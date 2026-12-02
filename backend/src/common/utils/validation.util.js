/**
 * RETAILQ - Shared Zod Validation Helpers
 * Ensures empty or whitespace-only optional fields normalize cleanly to `null`
 * (or `undefined`) so optional unique columns in MySQL never collide on "".
 */
const { z } = require('zod');

/**
 * Converts empty/whitespace strings to `null` and trims non-empty strings
 * before running the inner Zod string schema.
 */
function optionalNullableString(innerSchema = z.string()) {
  return z.preprocess((val) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    if (typeof val === 'string') {
      const trimmed = val.trim();
      return trimmed === '' ? null : trimmed;
    }
    return val;
  }, innerSchema.nullable().optional());
}

/**
 * Trims non-empty strings and turns "" / null into `undefined` (useful for create fields
 * where `undefined` means "let server auto-generate or use DB default").
 */
function optionalTrimmedString(innerSchema = z.string()) {
  return z.preprocess((val) => {
    if (val === undefined || val === null) return undefined;
    if (typeof val === 'string') {
      const trimmed = val.trim();
      return trimmed === '' ? undefined : trimmed;
    }
    return val;
  }, innerSchema.optional());
}

/** Coerces empty strings to `null` before optional UUID validation. */
function optionalNullableUuid(message = 'Invalid selection') {
  return optionalNullableString(z.string().uuid(message));
}

module.exports = {
  optionalNullableString,
  optionalTrimmedString,
  optionalNullableUuid,
};
