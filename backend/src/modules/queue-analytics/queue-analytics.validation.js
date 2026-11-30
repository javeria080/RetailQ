/**
 * RETAILQ - Queue Analytics Validation Schemas (Zod)
 */
const { z } = require('zod');

const createQueueAnalyticsSchema = {
  body: z.object({
    videoId: z.string().uuid().optional().nullable(),
    queueName: z.string().min(1).max(150),
    avgWaitTimeSeconds: z.coerce.number().int().min(0).optional(),
    maxQueueLength: z.coerce.number().int().min(0).optional(),
    date: z.coerce.date(),
  }),
};

const updateQueueAnalyticsSchema = {
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    videoId: z.string().uuid().optional().nullable(),
    queueName: z.string().min(1).max(150).optional(),
    avgWaitTimeSeconds: z.coerce.number().int().min(0).optional(),
    maxQueueLength: z.coerce.number().int().min(0).optional(),
    date: z.coerce.date().optional(),
  }),
};

const queueAnalyticsIdParamSchema = {
  params: z.object({ id: z.string().uuid() }),
};

const listQueueAnalyticsQuerySchema = {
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
  createSchema: createQueueAnalyticsSchema,
  updateSchema: updateQueueAnalyticsSchema,
  idParamSchema: queueAnalyticsIdParamSchema,
  listQuerySchema: listQueueAnalyticsQuerySchema,
};
