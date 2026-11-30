/**
 * RETAILQ - AI Assistant Validation Schemas
 */
const { z } = require('zod');

const chatSchema = {
  body: z.object({
    message: z.string().min(1, 'Message is required').max(1000, 'Message is too long'),
  }),
};

const historyQuerySchema = {
  query: z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
  }),
};

module.exports = { chatSchema, historyQuerySchema };
