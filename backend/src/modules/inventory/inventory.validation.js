/**
 * RETAILQ - Inventory Validation Schemas (Zod)
 */
const { z } = require('zod');
const { optionalNullableString } = require('../../common/utils/validation.util');

const optionalNullableDate = z.preprocess(
  (v) => (v === '' ? null : v),
  z.coerce.date().optional().nullable()
);

const createInventorySchema = {
  body: z.object({
    productId: z.string().uuid('Please select a valid product'),
    quantity: z.coerce.number().int().min(0, 'Quantity cannot be negative').optional(),
    reorderLevel: z.coerce.number().int().min(0, 'Reorder level cannot be negative').optional(),
    reorderQuantity: z.coerce.number().int().min(0, 'Reorder quantity cannot be negative').optional(),
    location: optionalNullableString(z.string().max(150)),
    lastRestockedAt: optionalNullableDate,
  }),
};

const updateInventorySchema = {
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    productId: z.string().uuid('Please select a valid product').optional(),
    quantity: z.coerce.number().int().min(0, 'Quantity cannot be negative').optional(),
    reorderLevel: z.coerce.number().int().min(0, 'Reorder level cannot be negative').optional(),
    reorderQuantity: z.coerce.number().int().min(0, 'Reorder quantity cannot be negative').optional(),
    location: optionalNullableString(z.string().max(150)),
    lastRestockedAt: optionalNullableDate,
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
