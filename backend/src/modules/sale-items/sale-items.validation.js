/**
 * RETAILQ - SaleItem Validation Schemas (Zod)
 */
const { z } = require('zod');

const createSaleItemSchema = {
  body: z.object({
    saleId: z.string().uuid('Please select a valid sale'),
    productId: z.string().uuid('Please select a valid product'),
    quantity: z.coerce.number().int().positive('Quantity must be at least 1'),
    unitPrice: z.coerce.number().nonnegative('Unit price cannot be negative').optional(),
    discount: z.coerce.number().nonnegative('Discount cannot be negative').optional(),
  }),
};

const updateSaleItemSchema = {
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    productId: z.string().uuid('Please select a valid product').optional(),
    quantity: z.coerce.number().int().positive('Quantity must be at least 1').optional(),
    unitPrice: z.coerce.number().nonnegative('Unit price cannot be negative').optional(),
    discount: z.coerce.number().nonnegative('Discount cannot be negative').optional(),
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
    categoryId: z.string().uuid().optional(),
    paymentMethod: z.enum(['CASH', 'CARD', 'MOBILE_WALLET', 'BANK_TRANSFER']).optional(),
    customerType: z.enum(['walkin', 'registered']).optional(),
    saleStatus: z.enum(['COMPLETED', 'REFUNDED', 'VOIDED', 'PENDING']).optional(),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
  }),
};

module.exports = {
  createSchema: createSaleItemSchema,
  updateSchema: updateSaleItemSchema,
  idParamSchema: saleItemIdParamSchema,
  listQuerySchema: listSaleItemQuerySchema,
};
