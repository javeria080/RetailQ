/**
 * RETAILQ - Report Validation Schemas (Zod)
 */
const { z } = require('zod');

const REPORT_TYPES = ['SALES_REPORT', 'INVENTORY_REPORT', 'FINANCIAL_REPORT', 'ANALYTICS_REPORT', 'CUSTOM'];

function isValidReportUrlOrPath(val) {
  if (val === null || val === undefined || val === '') return true;
  if (val.startsWith('/api/')) return true;
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const fileUrlSchema = z
  .string()
  .max(500)
  .refine(isValidReportUrlOrPath, { message: 'Must be a valid http(s) URL' })
  .optional()
  .nullable();

const createReportSchema = {
  body: z.object({
    title: z.string().min(2).max(200),
    type: z.enum(REPORT_TYPES),
    generatedBy: z.string().uuid().optional(),
    fileUrl: fileUrlSchema,
    periodStart: z.coerce.date().optional().nullable(),
    periodEnd: z.coerce.date().optional().nullable(),
  }),
};

const updateReportSchema = {
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    title: z.string().min(2).max(200).optional(),
    type: z.enum(REPORT_TYPES).optional(),
    generatedBy: z.string().uuid().optional(),
    fileUrl: fileUrlSchema,
    periodStart: z.coerce.date().optional().nullable(),
    periodEnd: z.coerce.date().optional().nullable(),
  }),
};

const uploadReportSchema = {
  body: z.object({
    title: z.string().trim().min(2).max(200).optional(),
    type: z.enum(REPORT_TYPES).default('CUSTOM'),
    periodStart: z.string().optional().nullable(),
    periodEnd: z.string().optional().nullable(),
  }),
};

const attachReportFileSchema = {
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    title: z.string().trim().min(2).max(200).optional(),
    type: z.enum(REPORT_TYPES).optional(),
    periodStart: z.string().optional().nullable(),
    periodEnd: z.string().optional().nullable(),
  }),
};

// POST /reports/generate - CUSTOM reports are manual link/upload entries, so only
// the four data-backed types can be generated.
const generateReportSchema = {
  body: z
    .object({
      type: z.enum(['SALES_REPORT', 'INVENTORY_REPORT', 'FINANCIAL_REPORT', 'ANALYTICS_REPORT']),
      title: z.string().min(2).max(200).optional(),
      format: z.enum(['xlsx', 'csv', 'pdf']).optional(),
      periodStart: z.coerce.date().optional().nullable(),
      periodEnd: z.coerce.date().optional().nullable(),
    })
    .refine((v) => !v.periodStart || !v.periodEnd || v.periodStart <= v.periodEnd, {
      message: 'Period start must be on or before period end',
      path: ['periodStart'],
    }),
};

const reportIdParamSchema = {
  params: z.object({ id: z.string().uuid() }),
};

const listReportQuerySchema = {
  query: z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    search: z.string().optional(),
    sortBy: z.string().optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
    type: z.enum(REPORT_TYPES).optional(),
    generatedBy: z.string().uuid().optional(),
  }),
};

module.exports = {
  createSchema: createReportSchema,
  generateSchema: generateReportSchema,
  updateSchema: updateReportSchema,
  uploadSchema: uploadReportSchema,
  attachFileSchema: attachReportFileSchema,
  idParamSchema: reportIdParamSchema,
  listQuerySchema: listReportQuerySchema,
};
