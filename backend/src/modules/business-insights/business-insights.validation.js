/**
 * RETAILQ - Business Insight Validation Schemas (Zod)
 */
const { z } = require('zod');

const INSIGHT_TYPES = [
  'SALES_TREND',
  'INVENTORY_ALERT',
  'INVENTORY_OVERSTOCK',
  'CUSTOMER_BEHAVIOR',
  'REVENUE_ANALYSIS',
  'PRODUCT_PERFORMANCE',
];

const createBusinessInsightSchema = {
  body: z.object({
    title: z.string().min(2).max(200),
    type: z.enum(INSIGHT_TYPES),
    description: z.string().min(2),
    metricValue: z.coerce.number().optional().nullable(),
    periodStart: z.coerce.date(),
    periodEnd: z.coerce.date(),
  }),
};

const updateBusinessInsightSchema = {
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    title: z.string().min(2).max(200).optional(),
    type: z.enum(INSIGHT_TYPES).optional(),
    description: z.string().min(2).optional(),
    metricValue: z.coerce.number().optional().nullable(),
    periodStart: z.coerce.date().optional(),
    periodEnd: z.coerce.date().optional(),
  }),
};

const businessInsightIdParamSchema = {
  params: z.object({ id: z.string().uuid() }),
};

const listBusinessInsightQuerySchema = {
  query: z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    search: z.string().optional(),
    sortBy: z.string().optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
    type: z.enum(INSIGHT_TYPES).optional(),
  }),
};

module.exports = {
  createSchema: createBusinessInsightSchema,
  updateSchema: updateBusinessInsightSchema,
  idParamSchema: businessInsightIdParamSchema,
  listQuerySchema: listBusinessInsightQuerySchema,
};
