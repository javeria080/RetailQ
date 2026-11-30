/**
 * RETAILQ - Customer Validation Schemas (Zod)
 */
const { z } = require('zod');

const createCustomerSchema = {
  body: z.object({
    fullName: z.string().min(2).max(150),
    email: z.string().email().optional().nullable(),
    phone: z.string().min(7).max(20).optional().nullable(),
    address: z.string().max(500).optional().nullable(),
    loyaltyPoints: z.coerce.number().int().min(0).optional(),
    isActive: z.boolean().optional(),
  }),
};

const updateCustomerSchema = {
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    fullName: z.string().min(2).max(150).optional(),
    email: z.string().email().optional().nullable(),
    phone: z.string().min(7).max(20).optional().nullable(),
    address: z.string().max(500).optional().nullable(),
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
