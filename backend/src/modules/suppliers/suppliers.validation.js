/**
 * RETAILQ - Supplier Validation Schemas (Zod)
 */
const { z } = require('zod');
const { optionalNullableString } = require('../../common/utils/validation.util');

const createSupplierSchema = {
  body: z.object({
    name: z.string().trim().min(2, 'Supplier name must be at least 2 characters').max(150),
    contactPerson: optionalNullableString(z.string().max(150)),
    email: optionalNullableString(z.string().email('Enter a valid email address')),
    phone: optionalNullableString(z.string().min(7, 'Phone must be at least 7 characters').max(20)),
    address: optionalNullableString(z.string().max(500)),
    isActive: z.boolean().optional(),
  }),
};

const updateSupplierSchema = {
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    name: z.string().trim().min(2, 'Supplier name must be at least 2 characters').max(150).optional(),
    contactPerson: optionalNullableString(z.string().max(150)),
    email: optionalNullableString(z.string().email('Enter a valid email address')),
    phone: optionalNullableString(z.string().min(7, 'Phone must be at least 7 characters').max(20)),
    address: optionalNullableString(z.string().max(500)),
    isActive: z.boolean().optional(),
  }),
};

const supplierIdParamSchema = {
  params: z.object({ id: z.string().uuid() }),
};

const listSupplierQuerySchema = {
  query: z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    search: z.string().optional(),
    sortBy: z.string().optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
    isActive: z.enum(['true', 'false']).optional(),
  }),
};

module.exports = {
  createSchema: createSupplierSchema,
  updateSchema: updateSupplierSchema,
  idParamSchema: supplierIdParamSchema,
  listQuerySchema: listSupplierQuerySchema,
};
