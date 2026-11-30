/**
 * RETAILQ - Video Validation Schemas (Zod)
 */
const { z } = require('zod');

const createVideoSchema = {
  body: z.object({
    title: z.string().min(2).max(200),
    sourceUrl: z.string().min(2),
    cameraLocation: z.string().max(150).optional().nullable(),
    durationSeconds: z.coerce.number().int().min(0).optional().nullable(),
    status: z.enum(['PENDING', 'PROCESSING', 'PROCESSED', 'FAILED']).optional(),
    recordedAt: z.coerce.date().optional().nullable(),
  }),
};

const updateVideoSchema = {
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    title: z.string().min(2).max(200).optional(),
    sourceUrl: z.string().min(2).optional(),
    cameraLocation: z.string().max(150).optional().nullable(),
    durationSeconds: z.coerce.number().int().min(0).optional().nullable(),
    status: z.enum(['PENDING', 'PROCESSING', 'PROCESSED', 'FAILED']).optional(),
    recordedAt: z.coerce.date().optional().nullable(),
  }),
};

const videoIdParamSchema = {
  params: z.object({ id: z.string().uuid() }),
};

// Multipart form fields arrive as strings (not JSON), and the file
// itself is validated separately by videoUpload.middleware.js - this
// only covers the accompanying text fields.
const uploadVideoSchema = {
  body: z.object({
    title: z.string().max(200).optional(),
    cameraLocation: z.string().max(150).optional(),
    recordedAt: z.string().optional(),
    zones: z.string().max(4000).optional(),
  }),
};

const listVideoQuerySchema = {
  query: z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    search: z.string().optional(),
    sortBy: z.string().optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
    status: z.enum(['PENDING', 'PROCESSING', 'PROCESSED', 'FAILED']).optional(),
  }),
};

module.exports = {
  createSchema: createVideoSchema,
  updateSchema: updateVideoSchema,
  idParamSchema: videoIdParamSchema,
  listQuerySchema: listVideoQuerySchema,
  uploadSchema: uploadVideoSchema,
};
