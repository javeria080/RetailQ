/**
 * RETAILQ - Product Validation Schemas (Zod)
 */
const { z } = require('zod');

const createProductSchema = {
  body: z.object({
    sku: z.string().min(2).max(100),
    name: z.string().min(2).max(200),
    description: z.string().max(2000).optional().nullable(),
    barcode: z.string().max(100).optional().nullable(),
    imageUrl: z.string().url().optional().nullable(),
    unit: z.string().max(30).optional(),
    costPrice: z.coerce.number().nonnegative(),
    unitPrice: z.coerce.number().nonnegative(),
    taxRate: z.coerce.number().min(0).max(100).optional(),
    categoryId: z.string().uuid().optional().nullable(),
    supplierId: z.string().uuid().optional().nullable(),
    isActive: z.boolean().optional(),
  }),
};

const updateProductSchema = {
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    sku: z.string().min(2).max(100).optional(),
    name: z.string().min(2).max(200).optional(),
    description: z.string().max(2000).optional().nullable(),
    barcode: z.string().max(100).optional().nullable(),
    imageUrl: z.string().url().optional().nullable(),
    unit: z.string().max(30).optional(),
    costPrice: z.coerce.number().nonnegative().optional(),
    unitPrice: z.coerce.number().nonnegative().optional(),
    taxRate: z.coerce.number().min(0).max(100).optional(),
    categoryId: z.string().uuid().optional().nullable(),
    supplierId: z.string().uuid().optional().nullable(),
    isActive: z.boolean().optional(),
  }),
};

const productIdParamSchema = {
  params: z.object({ id: z.string().uuid() }),
};

const listProductQuerySchema = {
  query: z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    search: z.string().optional(),
    sortBy: z.string().optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
    isActive: z.enum(['true', 'false']).optional(),
    categoryId: z.string().uuid().optional(),
    supplierId: z.string().uuid().optional(),
  }),
};

module.exports = {
  createSchema: createProductSchema,
  updateSchema: updateProductSchema,
  idParamSchema: productIdParamSchema,
  listQuerySchema: listProductQuerySchema,
};
