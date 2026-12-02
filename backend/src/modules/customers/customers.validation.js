/**
 * RETAILQ - Customer Validation Schemas (Zod)
 */
const { z } = require('zod');
const { optionalNullableString } = require('../../common/utils/validation.util');

const createCustomerSchema = {
  body: z.object({
    fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(150),
    email: optionalNullableString(z.string().email('Enter a valid email address')),
    phone: optionalNullableString(z.string().min(7, 'Phone must be at least 7 characters').max(20)),
    address: optionalNullableString(z.string().max(500)),
    loyaltyPoints: z.coerce.number().int().min(0).optional(),
    isActive: z.boolean().optional(),
  }),
};

const updateCustomerSchema = {
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(150).optional(),
    email: optionalNullableString(z.string().email('Enter a valid email address')),
    phone: optionalNullableString(z.string().min(7, 'Phone must be at least 7 characters').max(20)),
    address: optionalNullableString(z.string().max(500)),
    loyaltyPoints: z.coerce.number().int().min(0).optional(),
    isActive: z.boolean().optional(),
  }),
};

const customerIdParamSchema = {
  params: z.object({ id: z.string().uuid() }),
};

const listCustomerQuerySchema = {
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
  createSchema: createCustomerSchema,
  updateSchema: updateCustomerSchema,
  idParamSchema: customerIdParamSchema,
  listQuerySchema: listCustomerQuerySchema,
};
