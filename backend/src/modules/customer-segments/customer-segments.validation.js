/**
 * RETAILQ - Customer Segment Validation Schemas (Zod)
 */
const { z } = require('zod');

const SEGMENT_ENUM = z.enum([
  'CHAMPIONS',
  'LOYAL_CUSTOMERS',
  'POTENTIAL_LOYALIST',
  'NEW_CUSTOMERS',
  'AT_RISK',
  'CANT_LOSE',
  'HIBERNATING',
  'LOST',
]);

const listQuerySchema = {
  query: z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    sortBy: z.string().optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
    segment: SEGMENT_ENUM.optional(),
    clusterId: z.string().optional(),
  }),
};

const idParamSchema = {
  params: z.object({ id: z.string().uuid() }),
};

const customerIdParamSchema = {
  params: z.object({ customerId: z.string().uuid() }),
};

module.exports = { listQuerySchema, idParamSchema, customerIdParamSchema, SEGMENT_ENUM };
