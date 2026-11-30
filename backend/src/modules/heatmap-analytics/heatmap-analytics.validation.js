/**
 * RETAILQ - Heatmap Analytics Validation Schemas (Zod)
 */
const { z } = require('zod');

const createHeatmapAnalyticsSchema = {
  body: z.object({
    videoId: z.string().uuid().optional().nullable(),
    zoneName: z.string().min(1).max(150),
    intensityScore: z.coerce.number().min(0),
    avgDwellSeconds: z.coerce.number().min(0).optional().nullable(),
    date: z.coerce.date(),
  }),
};

const updateHeatmapAnalyticsSchema = {
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    videoId: z.string().uuid().optional().nullable(),
    zoneName: z.string().min(1).max(150).optional(),
    intensityScore: z.coerce.number().min(0).optional(),
    avgDwellSeconds: z.coerce.number().min(0).optional().nullable(),
    date: z.coerce.date().optional(),
  }),
};

const heatmapAnalyticsIdParamSchema = {
  params: z.object({ id: z.string().uuid() }),
};

const listHeatmapAnalyticsQuerySchema = {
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
  createSchema: createHeatmapAnalyticsSchema,
  updateSchema: updateHeatmapAnalyticsSchema,
  idParamSchema: heatmapAnalyticsIdParamSchema,
  listQuerySchema: listHeatmapAnalyticsQuerySchema,
};
