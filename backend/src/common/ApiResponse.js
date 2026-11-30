/**
 * RETAILQ - Standardized Success Response Envelope
 * Ensures every successful API response follows the same shape:
 * { success, statusCode, message, data, meta }
 */
class ApiResponse {
  constructor(statusCode, data = null, message = 'Success', meta = null) {
    this.success = statusCode < 400;
    this.statusCode = statusCode;
    this.message = message;
    this.data = data;
    if (meta) this.meta = meta;
  }
}

module.exports = ApiResponse;
