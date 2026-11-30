/**
 * RETAILQ - SaleItem Validation Schemas (Zod)
 */
const { z } = require('zod');

const createSaleItemSchema = {
  body: z.object({
    saleId: z.string().uuid(),
    productId: z.string().uuid(),
    quantity: z.coerce.number().int().positive(),
    unitPrice: z.coerce.number().nonnegative(),
    discount: z.coerce.number().nonnegative().optional(),
  }),
};

const updateSaleItemSchema = {
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    quantity: z.coerce.number().int().positive().optional(),
    unitPrice: z.coerce.number().nonnegative().optional(),
    discount: z.coerce.number().nonnegative().optional(),
  }),
};

const saleItemIdParamSchema = {
  params: z.object({ id: z.string().uuid() }),
};

const listSaleItemQuerySchema = {
  query: z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    search: z.string().optional(),
    sortBy: z.string().optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
    saleId: z.string().uuid().optional(),
    productId: z.string().uuid().optional(),
  }),
};

module.exports = {
  createSchema: createSaleItemSchema,
  updateSchema: updateSaleItemSchema,
  idParamSchema: saleItemIdParamSchema,
  listQuerySchema: listSaleItemQuerySchema,
};
