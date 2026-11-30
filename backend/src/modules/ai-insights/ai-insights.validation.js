/**
 * RETAILQ - AI Insights Validation Schemas (Zod)
 */
const { z } = require('zod');

const VALID_MODELS = ['sales-forecast', 'inventory', 'segmentation', 'recommendations', 'anomalies', 'insights'];

const trainOptionsBody = z.object({
  productId: z.string().uuid().optional().nullable(),
  horizonDays: z.coerce.number().int().min(1).max(90).optional(),
  topN: z.coerce.number().int().min(1).max(20).optional(),
});

const trainModelSchema = {
  params: z.object({
    model: z.enum(VALID_MODELS),
  }),
  body: trainOptionsBody.optional(),
};

const trainAllSchema = {
  body: trainOptionsBody.optional(),
};

const jobIdParamSchema = {
  params: z.object({
    jobId: z.string().uuid(),
  }),
};

module.exports = { trainModelSchema, trainAllSchema, jobIdParamSchema };
