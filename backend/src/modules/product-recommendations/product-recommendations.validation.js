/**
 * RETAILQ - Product Recommendation Validation Schemas (Zod)
 */
const { z } = require('zod');

const listQuerySchema = {
  query: z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    sortBy: z.string().optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
    productId: z.string().uuid().optional(),
    recommendedProductId: z.string().uuid().optional(),
  }),
};

const idParamSchema = {
  params: z.object({ id: z.string().uuid() }),
};

const productIdParamSchema = {
  params: z.object({ productId: z.string().uuid() }),
  query: z.object({ limit: z.coerce.number().int().min(1).max(100).optional() }),
};

module.exports = { listQuerySchema, idParamSchema, productIdParamSchema };
