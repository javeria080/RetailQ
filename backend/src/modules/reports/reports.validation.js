/**
 * RETAILQ - Report Validation Schemas (Zod)
 */
const { z } = require('zod');
const { optionalNullableString, optionalTrimmedString } = require('../../common/utils/validation.util');

const REPORT_TYPES = ['SALES_REPORT', 'INVENTORY_REPORT', 'FINANCIAL_REPORT', 'ANALYTICS_REPORT', 'CUSTOM'];

const optionalNullableDate = z.preprocess(
  (v) => (v === '' ? null : v),
  z.coerce.date().optional().nullable()
);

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

const fileUrlSchema = optionalNullableString(
  z
    .string()
    .max(500)
    .refine(isValidReportUrlOrPath, { message: 'Must be a valid http(s) URL' })
);

const createReportSchema = {
  body: z.object({
    title: z.string().trim().min(2, 'Title must be at least 2 characters').max(200),
    type: z.enum(REPORT_TYPES),
    generatedBy: optionalTrimmedString(z.string().uuid()),
    fileUrl: fileUrlSchema,
    periodStart: optionalNullableDate,
    periodEnd: optionalNullableDate,
  }),
};

const updateReportSchema = {
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    title: z.string().trim().min(2, 'Title must be at least 2 characters').max(200).optional(),
    type: z.enum(REPORT_TYPES).optional(),
    generatedBy: optionalTrimmedString(z.string().uuid()),
    fileUrl: fileUrlSchema,
    periodStart: optionalNullableDate,
    periodEnd: optionalNullableDate,
  }),
};

const uploadReportSchema = {
  body: z.object({
    title: optionalTrimmedString(z.string().min(2).max(200)),
    type: z.enum(REPORT_TYPES).default('CUSTOM'),
    periodStart: optionalNullableString(z.string()),
    periodEnd: optionalNullableString(z.string()),
  }),
};

const attachReportFileSchema = {
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    title: optionalTrimmedString(z.string().min(2).max(200)),
    type: z.enum(REPORT_TYPES).optional(),
    periodStart: optionalNullableString(z.string()),
    periodEnd: optionalNullableString(z.string()),
  }),
};

// POST /reports/generate - CUSTOM reports are manual link/upload entries, so only
// the four data-backed types can be generated.
const generateReportSchema = {
  body: z
    .object({
      type: z.enum(['SALES_REPORT', 'INVENTORY_REPORT', 'FINANCIAL_REPORT', 'ANALYTICS_REPORT']),
      title: optionalTrimmedString(z.string().min(2).max(200)),
      format: z.enum(['xlsx', 'csv', 'pdf']).optional(),
      periodStart: optionalNullableDate,
      periodEnd: optionalNullableDate,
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
