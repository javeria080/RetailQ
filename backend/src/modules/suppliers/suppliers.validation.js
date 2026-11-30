/**
 * RETAILQ - Supplier Validation Schemas (Zod)
 */
const { z } = require('zod');

const createSupplierSchema = {
  body: z.object({
    name: z.string().min(2).max(150),
    contactPerson: z.string().max(150).optional().nullable(),
    email: z.string().email().optional().nullable(),
    phone: z.string().min(7).max(20).optional().nullable(),
    address: z.string().max(500).optional().nullable(),
    isActive: z.boolean().optional(),
  }),
};

const updateSupplierSchema = {
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    name: z.string().min(2).max(150).optional(),
    contactPerson: z.string().max(150).optional().nullable(),
    email: z.string().email().optional().nullable(),
    phone: z.string().min(7).max(20).optional().nullable(),
    address: z.string().max(500).optional().nullable(),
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
