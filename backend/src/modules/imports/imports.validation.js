/**
 * RETAILQ - Import Validation Schemas
 * The uploaded file itself is validated in imports.service.js
 * (format/columns/rows); these Zod schemas cover route params,
 * query params, and the small set of body/query options that ride
 * alongside a multipart upload.
 */
const { z } = require('zod');

const IMPORT_TYPES = ['PRODUCTS', 'CUSTOMERS', 'INVENTORY', 'SALES'];

const typeParamSchema = {
  params: z.object({
    type: z
      .string()
      .transform((v) => v.toUpperCase())
      .refine((v) => IMPORT_TYPES.includes(v), {
        message: `Import type must be one of: ${IMPORT_TYPES.join(', ')}`,
      }),
  }),
};

const executeOptionsSchema = {
  params: typeParamSchema.params,
  query: z.object({
    skipDuplicates: z.enum(['true', 'false']).optional(),
    inventoryMode: z.enum(['add', 'set']).optional(),
    days: z.coerce.number().int().min(1).max(365).optional(),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    rowCount: z.coerce.number().int().min(5).max(500).optional(),
  }),
};

const demoDatasetQuerySchema = {
  params: typeParamSchema.params,
  query: z.object({
    days: z.coerce.number().int().min(1).max(365).optional(),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    rowCount: z.coerce.number().int().min(5).max(500).optional(),
  }),
};

const urlImportSchema = {
  params: typeParamSchema.params,
  query: z.object({
    skipDuplicates: z.enum(['true', 'false']).optional(),
    inventoryMode: z.enum(['add', 'set']).optional(),
  }),
  body: z.object({
    url: z.string().trim().url('Please enter a valid http(s) URL to a CSV or Excel file'),
    columnMapping: z.union([z.record(z.string()), z.string()]).optional(),
    inventoryMode: z.enum(['add', 'set']).optional(),
  }),
};

const idParamSchema = {
  params: z.object({ id: z.string().uuid('A valid import log id is required') }),
};

const listLogsQuerySchema = {
  query: z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    sortBy: z.string().optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
    type: z.enum(IMPORT_TYPES).optional(),
    status: z.enum(['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'ROLLED_BACK']).optional(),
    importedById: z.string().optional(),
  }),
};

module.exports = {
  IMPORT_TYPES,
  typeParamSchema,
  executeOptionsSchema,
  demoDatasetQuerySchema,
  urlImportSchema,
  idParamSchema,
  listLogsQuerySchema,
};
