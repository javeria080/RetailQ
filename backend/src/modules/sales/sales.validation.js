/**
 * RETAILQ - Sale Validation Schemas (Zod)
 */
const { z } = require('zod');
const { optionalNullableString, optionalTrimmedString, optionalNullableUuid } = require('../../common/utils/validation.util');

const saleItemSchema = z.object({
  productId: z.string().uuid(),
  quantity: z.coerce.number().int().positive('Quantity must be at least 1'),
  discount: z.coerce.number().nonnegative('Discount cannot be negative').optional(),
});

// NOTE: `taxTotal` and `unitPrice` are computed server-side from each
// product's authoritative catalog `unitPrice` and `taxRate`.
const createSaleSchema = {
  body: z.object({
    invoiceNumber: optionalTrimmedString(z.string().min(3, 'Invoice number must be at least 3 characters').max(50)),
    customerId: optionalNullableUuid('Invalid customer selection'),
    paymentMethod: z.enum(['CASH', 'CARD', 'MOBILE_WALLET', 'BANK_TRANSFER']).optional(),
    discount: z.coerce.number().nonnegative('Discount cannot be negative').optional(),
    notes: optionalNullableString(z.string().max(1000)),
    items: z.array(saleItemSchema).min(1, 'A sale must include at least one line item'),
  }),
};

const updateSaleSchema = {
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    customerId: optionalNullableUuid('Invalid customer selection'),
    paymentMethod: z.enum(['CASH', 'CARD', 'MOBILE_WALLET', 'BANK_TRANSFER']).optional(),
    notes: optionalNullableString(z.string().max(1000)),
  }),
};

const saleIdParamSchema = {
  params: z.object({ id: z.string().uuid() }),
};

const listSaleQuerySchema = {
  query: z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    search: z.string().optional(),
    sortBy: z.string().optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
    status: z.enum(['COMPLETED', 'REFUNDED', 'VOIDED', 'PENDING']).optional(),
    paymentMethod: z.enum(['CASH', 'CARD', 'MOBILE_WALLET', 'BANK_TRANSFER']).optional(),
    customerId: z.string().uuid().optional(),
    customerType: z.enum(['walkin', 'registered']).optional(),
    userId: z.string().uuid().optional(),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
  }),
};

module.exports = {
  createSchema: createSaleSchema,
  updateSchema: updateSaleSchema,
  idParamSchema: saleIdParamSchema,
  listQuerySchema: listSaleQuerySchema,
};
