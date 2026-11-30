/**
 * RETAILQ - Inventory Validation Schemas (Zod)
 */
const { z } = require('zod');

const createInventorySchema = {
  body: z.object({
    productId: z.string().uuid(),
    quantity: z.coerce.number().int().min(0).optional(),
    reorderLevel: z.coerce.number().int().min(0).optional(),
    reorderQuantity: z.coerce.number().int().min(0).optional(),
    location: z.string().max(150).optional().nullable(),
    lastRestockedAt: z.coerce.date().optional().nullable(),
  }),
};

const updateInventorySchema = {
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    productId: z.string().uuid().optional(),
    quantity: z.coerce.number().int().min(0).optional(),
    reorderLevel: z.coerce.number().int().min(0).optional(),
    reorderQuantity: z.coerce.number().int().min(0).optional(),
    location: z.string().max(150).optional().nullable(),
    lastRestockedAt: z.coerce.date().optional().nullable(),
  }),
};

const inventoryIdParamSchema = {
  params: z.object({ id: z.string().uuid() }),
};

const listInventoryQuerySchema = {
  query: z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    search: z.string().optional(),
    sortBy: z.string().optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
    productId: z.string().uuid().optional(),
  }),
};

module.exports = {
  createSchema: createInventorySchema,
  updateSchema: updateInventorySchema,
  idParamSchema: inventoryIdParamSchema,
  listQuerySchema: listInventoryQuerySchema,
};
