/**
 * RETAILQ - Sales Anomaly Validation Schemas (Zod)
 */
const { z } = require('zod');

const listQuerySchema = {
  query: z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    sortBy: z.string().optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
    severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
    isReviewed: z.enum(['true', 'false']).optional(),
  }),
};

const idParamSchema = {
  params: z.object({ id: z.string().uuid() }),
};

module.exports = { listQuerySchema, idParamSchema };
