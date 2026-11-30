/**
 * RETAILQ - Tracking Analytics Validation Schemas (Zod)
 */
const { z } = require('zod');

const createTrackingAnalyticsSchema = {
  body: z.object({
    videoId: z.string().uuid().optional().nullable(),
    objectType: z.enum(['PERSON', 'CART', 'STAFF', 'UNKNOWN']).optional(),
    trackId: z.string().min(1).max(150),
    path: z.any().optional().nullable(),
    enteredAt: z.coerce.date(),
    exitedAt: z.coerce.date().optional().nullable(),
  }),
};

const updateTrackingAnalyticsSchema = {
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    videoId: z.string().uuid().optional().nullable(),
    objectType: z.enum(['PERSON', 'CART', 'STAFF', 'UNKNOWN']).optional(),
    trackId: z.string().min(1).max(150).optional(),
    path: z.any().optional().nullable(),
    enteredAt: z.coerce.date().optional(),
    exitedAt: z.coerce.date().optional().nullable(),
  }),
};

const trackingAnalyticsIdParamSchema = {
  params: z.object({ id: z.string().uuid() }),
};

const listTrackingAnalyticsQuerySchema = {
  query: z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    search: z.string().optional(),
    sortBy: z.string().optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
    videoId: z.string().uuid().optional(),
    objectType: z.enum(['PERSON', 'CART', 'STAFF', 'UNKNOWN']).optional(),
  }),
};

module.exports = {
  createSchema: createTrackingAnalyticsSchema,
  updateSchema: updateTrackingAnalyticsSchema,
  idParamSchema: trackingAnalyticsIdParamSchema,
  listQuerySchema: listTrackingAnalyticsQuerySchema,
};
