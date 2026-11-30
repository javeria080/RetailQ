/**
 * RETAILQ - Visitor Analytics Validation Schemas (Zod)
 */
const { z } = require('zod');

const createVisitorAnalyticsSchema = {
  body: z.object({
    videoId: z.string().uuid().optional().nullable(),
    date: z.coerce.date(),
    totalVisitors: z.coerce.number().int().min(0).optional(),
    newVisitors: z.coerce.number().int().min(0).optional(),
    returningVisitors: z.coerce.number().int().min(0).optional(),
    avgDwellTimeSeconds: z.coerce.number().int().min(0).optional(),
  }),
};

const updateVisitorAnalyticsSchema = {
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    videoId: z.string().uuid().optional().nullable(),
    date: z.coerce.date().optional(),
    totalVisitors: z.coerce.number().int().min(0).optional(),
    newVisitors: z.coerce.number().int().min(0).optional(),
    returningVisitors: z.coerce.number().int().min(0).optional(),
    avgDwellTimeSeconds: z.coerce.number().int().min(0).optional(),
  }),
};

const visitorAnalyticsIdParamSchema = {
  params: z.object({ id: z.string().uuid() }),
};

const listVisitorAnalyticsQuerySchema = {
  query: z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    search: z.string().optional(),
    sortBy: z.string().optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
    videoId: z.string().uuid().optional(),
  }),
};

module.exports = {
  createSchema: createVisitorAnalyticsSchema,
  updateSchema: updateVisitorAnalyticsSchema,
  idParamSchema: visitorAnalyticsIdParamSchema,
  listQuerySchema: listVisitorAnalyticsQuerySchema,
};
