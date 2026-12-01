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
    lineConfig: z.string().max(4000).optional(),
  }),
};

const SOURCE_TYPE_ENUM = z.enum(['RTSP', 'HTTP', 'WEBCAM']);

const createCameraSchema = {
  body: z.object({
    name: z.string().trim().min(2).max(150),
    sourceType: SOURCE_TYPE_ENUM.default('RTSP'),
    streamUrl: z.string().trim().min(1).max(500),
    cameraLocation: z.string().trim().max(150).optional().nullable(),
    username: z.string().trim().max(150).optional().nullable(),
    password: z.string().max(200).optional().nullable(),
    frameSkip: z.coerce.number().int().min(1).max(60).default(5),
    storeRawVideo: z.boolean().default(false),
    zonesConfig: z.record(z.any()).optional().nullable(),
    lineConfig: z.record(z.any()).optional().nullable(),
    isActive: z.boolean().default(true),
  }),
};

const updateCameraSchema = {
  params: z.object({ cameraId: z.string().uuid() }),
  body: z.object({
    name: z.string().trim().min(2).max(150).optional(),
    sourceType: SOURCE_TYPE_ENUM.optional(),
    streamUrl: z.string().trim().min(1).max(500).optional(),
    cameraLocation: z.string().trim().max(150).optional().nullable(),
    username: z.string().trim().max(150).optional().nullable(),
    password: z.string().max(200).optional().nullable(),
    clearPassword: z.boolean().optional(),
    frameSkip: z.coerce.number().int().min(1).max(60).optional(),
    storeRawVideo: z.boolean().optional(),
    zonesConfig: z.record(z.any()).optional().nullable(),
    lineConfig: z.record(z.any()).optional().nullable(),
    isActive: z.boolean().optional(),
  }),
};

const cameraIdParamSchema = {
  params: z.object({ cameraId: z.string().uuid() }),
};

const testCameraSchema = {
  body: z.object({
    cameraId: z.string().uuid().optional(),
    sourceType: SOURCE_TYPE_ENUM.optional(),
    streamUrl: z.string().trim().max(500).optional(),
    username: z.string().trim().max(150).optional().nullable(),
    password: z.string().max(200).optional().nullable(),
  }),
};

const startStreamSchema = {
  body: z.object({
    cameraId: z.string().uuid().optional(),
    title: z.string().trim().max(200).optional(),
    sourceType: SOURCE_TYPE_ENUM.optional(),
    streamUrl: z.string().trim().max(500).optional(),
    cameraLocation: z.string().trim().max(150).optional().nullable(),
    username: z.string().trim().max(150).optional().nullable(),
    password: z.string().max(200).optional().nullable(),
    frameSkip: z.coerce.number().int().min(1).max(60).optional(),
    maxFrames: z.coerce.number().int().min(5).max(1000).optional(),
    storeRawVideo: z.boolean().optional(),
    zones: z.record(z.any()).optional().nullable(),
    lineConfig: z.record(z.any()).optional().nullable(),
  }),
};

const webcamCaptureSchema = {
  body: z.object({
    title: z.string().trim().max(200).optional(),
    cameraLocation: z.string().trim().max(150).optional().nullable(),
    frames: z.array(z.string().min(20)).min(1).max(60),
    intervalSeconds: z.coerce.number().min(0.2).max(10).default(1.0),
    zones: z.record(z.any()).optional().nullable(),
    lineConfig: z.record(z.any()).optional().nullable(),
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
  createCameraSchema,
  updateCameraSchema,
  cameraIdParamSchema,
  testCameraSchema,
  startStreamSchema,
  webcamCaptureSchema,
};
