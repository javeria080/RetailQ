/**
 * RETAILQ - ML Model Validation Schemas (Zod)
 */
const { z } = require('zod');

const listQuerySchema = {
  query: z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    search: z.string().optional(),
    sortBy: z.string().optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
    name: z.string().optional(),
    status: z.enum(['TRAINING', 'READY', 'FAILED', 'STALE']).optional(),
  }),
};

const idParamSchema = {
  params: z.object({ id: z.string().uuid() }),
};

module.exports = { listQuerySchema, idParamSchema };
