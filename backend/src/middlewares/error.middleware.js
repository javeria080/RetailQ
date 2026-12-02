/**
 * RETAILQ - Global Error Handling Middleware
 * MUST be registered LAST in app.js (after all routes).
 * Converts any thrown error (ApiError or unexpected) into a
 * consistent JSON response and logs it.
 */
const { prisma } = require('../config/db');
const env = require('../config/env');
const logger = require('../config/logger');
const ApiError = require('../common/ApiError');

// 404 handler - for unmatched routes
const notFoundHandler = (req, res, next) => {
  next(ApiError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
};

const FK_FIELD_MAP = {
  category_id: 'categoryId',
  supplier_id: 'supplierId',
  customer_id: 'customerId',
  product_id: 'productId',
  parent_id: 'parentId',
  sale_id: 'saleId',
  user_id: 'userId',
  generated_by: 'generatedBy',
};

async function buildP2002Error(err, req) {
  const rawTarget = err.meta?.target;
  const targetStr = Array.isArray(rawTarget) ? rawTarget.join(',') : String(rawTarget || '');
  const lowerTarget = targetStr.toLowerCase();
  const body = req?.body || {};
  const path = `${req?.baseUrl || ''}${req?.path || ''}`.toLowerCase();

  try {
    if (lowerTarget.includes('products_sku_key') || (lowerTarget.includes('sku') && path.includes('product'))) {
      const sku = typeof body.sku === 'string' ? body.sku.trim().toUpperCase() : '';
      const existing = sku
        ? await prisma.product.findUnique({ where: { sku }, select: { name: true, sku: true } })
        : null;
      const msg = existing
        ? `SKU '${existing.sku}' is already used by product '${existing.name}'. Use a different SKU or leave empty to auto-generate.`
        : `This SKU is already in use by another product. Use a different SKU or leave empty to auto-generate.`;
      return ApiError.conflict(msg, [{ field: 'sku', message: msg }]);
    }

    if (lowerTarget.includes('products_barcode_key') || lowerTarget.includes('barcode')) {
      const barcode = typeof body.barcode === 'string' ? body.barcode.trim() : '';
      const existing = barcode
        ? await prisma.product.findUnique({ where: { barcode }, select: { name: true, barcode: true } })
        : null;
      const msg = existing
        ? `Barcode '${existing.barcode}' is already assigned to product '${existing.name}'. Leave barcode empty if not needed.`
        : `This barcode is already assigned to another product. Leave barcode empty if not needed.`;
      return ApiError.conflict(msg, [{ field: 'barcode', message: msg }]);
    }

    if (lowerTarget.includes('customers_email_key') || (lowerTarget.includes('email') && path.includes('customer'))) {
      const email = typeof body.email === 'string' ? body.email.trim() : '';
      const existing = email
        ? await prisma.customer.findUnique({ where: { email }, select: { fullName: true, email: true } })
        : null;
      const msg = existing
        ? `Email '${existing.email}' is already used by customer '${existing.fullName}'.`
        : `This email is already registered to another customer.`;
      return ApiError.conflict(msg, [{ field: 'email', message: msg }]);
    }

    if (lowerTarget.includes('customers_phone_key') || (lowerTarget.includes('phone') && path.includes('customer'))) {
      const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
      const existing = phone
        ? await prisma.customer.findUnique({ where: { phone }, select: { fullName: true, phone: true } })
        : null;
      const msg = existing
        ? `Phone number '${existing.phone}' is already registered to customer '${existing.fullName}'.`
        : `This phone number is already registered to another customer.`;
      return ApiError.conflict(msg, [{ field: 'phone', message: msg }]);
    }

    if (lowerTarget.includes('users_email_key') || (lowerTarget.includes('email') && path.includes('user'))) {
      const email = typeof body.email === 'string' ? body.email.trim() : '';
      const existing = email
        ? await prisma.user.findUnique({ where: { email }, select: { fullName: true, email: true } })
        : null;
      const msg = existing
        ? `Email '${existing.email}' is already registered to user '${existing.fullName}'.`
        : `This email is already registered to another user account.`;
      return ApiError.conflict(msg, [{ field: 'email', message: msg }]);
    }

    if (lowerTarget.includes('users_phone_key') || (lowerTarget.includes('phone') && path.includes('user'))) {
      const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
      const existing = phone
        ? await prisma.user.findUnique({ where: { phone }, select: { fullName: true, phone: true } })
        : null;
      const msg = existing
        ? `Phone number '${existing.phone}' is already registered to user '${existing.fullName}'.`
        : `This phone number is already registered to another user.`;
      return ApiError.conflict(msg, [{ field: 'phone', message: msg }]);
    }

    if (lowerTarget.includes('invoice_number') || lowerTarget.includes('sales_invoice_number_key')) {
      const inv = typeof body.invoiceNumber === 'string' ? body.invoiceNumber.trim() : '';
      const msg = inv
        ? `Invoice number '${inv}' is already in use. Leave it empty to auto-generate.`
        : `This invoice number is already in use.`;
      return ApiError.conflict(msg, [{ field: 'invoiceNumber', message: msg }]);
    }

    if (lowerTarget.includes('inventory_product_id_key') || (lowerTarget.includes('product_id') && path.includes('inventor'))) {
      const msg = 'An inventory record already exists for this product. Edit the existing inventory entry instead.';
      return ApiError.conflict(msg, [{ field: 'productId', message: msg }]);
    }
  } catch {
    // Fall through to generic friendly P2002 formatting if diagnostic query fails
  }

  const cleanedField = lowerTarget
    .replace(/^[a-z]+_/, '')
    .replace(/_key$/, '')
    .replace(/_([a-z])/g, (_, ch) => ch.toUpperCase());
  const msg = cleanedField
    ? `A record with this ${cleanedField} already exists. Please use a unique value.`
    : 'A duplicate record with these details already exists.';
  return ApiError.conflict(msg, cleanedField ? [{ field: cleanedField, message: msg }] : []);
}

function buildP2003Error(err, req) {
  if (req?.method === 'DELETE') {
    return ApiError.conflict('This record is linked to existing sales, inventory, or items and cannot be deleted.');
  }
  const rawField = String(err.meta?.field_name || '');
  const matchedKey = Object.keys(FK_FIELD_MAP).find((k) => rawField.toLowerCase().includes(k));
  const field = matchedKey ? FK_FIELD_MAP[matchedKey] : undefined;
  const msg = 'Selected reference does not exist or is no longer available.';
  return ApiError.badRequest(msg, field ? [{ field, message: msg }] : []);
}

// Central error formatter
// eslint-disable-next-line no-unused-vars
const errorHandler = async (err, req, res, next) => {
  let error = err;

  if (error.type === 'entity.parse.failed') {
    error = ApiError.badRequest('Invalid JSON request payload');
  }

  // Convert Prisma known errors into friendly field-level ApiError responses
  if (error.code && typeof error.code === 'string' && error.code.startsWith('P')) {
    if (error.code === 'P2002') {
      error = await buildP2002Error(error, req);
    } else if (error.code === 'P2003') {
      error = buildP2003Error(error, req);
    } else if (error.code === 'P2025') {
      error = ApiError.notFound('The requested record no longer exists or could not be found.');
    } else {
      error = ApiError.internal('Database error occurred');
    }
  }

  // Convert non-ApiError into a generic ApiError (unexpected/programmer errors)
  if (!(error instanceof ApiError)) {
    const statusCode = error.statusCode || 500;
    const message = error.message || 'Internal Server Error';
    error = new ApiError(statusCode, message, [], false, err.stack);
  }

  const response = {
    success: false,
    statusCode: error.statusCode,
    message: error.message,
    ...(error.errors?.length ? { errors: error.errors } : {}),
    ...(env.isDevelopment() ? { stack: error.stack } : {}),
  };

  if (error.statusCode >= 500) {
    logger.error(`${req.method} ${req.originalUrl} -> ${error.message}\n${error.stack}`);
  } else {
    logger.warn(`${req.method} ${req.originalUrl} -> ${error.statusCode} ${error.message}`);
  }

  res.status(error.statusCode).json(response);
};

module.exports = { notFoundHandler, errorHandler };
