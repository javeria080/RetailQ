/**
 * RETAILQ - Forecast Validation Schemas (Zod)
 */
const { z } = require('zod');

const createForecastSchema = {
  body: z.object({
    type: z.enum(['DEMAND_FORECAST', 'SALES_FORECAST', 'REVENUE_FORECAST', 'INVENTORY_FORECAST']),
    productId: z.string().uuid().optional().nullable(),
    periodStart: z.coerce.date(),
    periodEnd: z.coerce.date(),
    predictedValue: z.coerce.number(),
    lowerBound: z.coerce.number().optional().nullable(),
    upperBound: z.coerce.number().optional().nullable(),
    confidenceScore: z.coerce.number().min(0).max(100).optional(),
  }),
};

const updateForecastSchema = {
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    type: z.enum(['DEMAND_FORECAST', 'SALES_FORECAST', 'REVENUE_FORECAST', 'INVENTORY_FORECAST']).optional(),
    productId: z.string().uuid().optional().nullable(),
    periodStart: z.coerce.date().optional(),
    periodEnd: z.coerce.date().optional(),
    predictedValue: z.coerce.number().optional(),
    lowerBound: z.coerce.number().optional().nullable(),
    upperBound: z.coerce.number().optional().nullable(),
    confidenceScore: z.coerce.number().min(0).max(100).optional(),
  }),
};

const forecastIdParamSchema = {
  params: z.object({ id: z.string().uuid() }),
};

const listForecastQuerySchema = {
  query: z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    search: z.string().optional(),
    sortBy: z.string().optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
    type: z.enum(['DEMAND_FORECAST', 'SALES_FORECAST', 'REVENUE_FORECAST', 'INVENTORY_FORECAST']).optional(),
    productId: z.string().uuid().optional(),
  }),
};

module.exports = {
  createSchema: createForecastSchema,
  updateSchema: updateForecastSchema,
  idParamSchema: forecastIdParamSchema,
  listQuerySchema: listForecastQuerySchema,
};
