/**
 * RETAILQ - Report Validation Schemas (Zod)
 */
const { z } = require('zod');

const createReportSchema = {
  body: z.object({
    title: z.string().min(2).max(200),
    type: z.enum(['SALES_REPORT', 'INVENTORY_REPORT', 'FINANCIAL_REPORT', 'ANALYTICS_REPORT', 'CUSTOM']),
    generatedBy: z.string().uuid().optional(),
    fileUrl: z.string().url().optional().nullable(),
    periodStart: z.coerce.date().optional().nullable(),
    periodEnd: z.coerce.date().optional().nullable(),
  }),
};

const updateReportSchema = {
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    title: z.string().min(2).max(200).optional(),
    type: z.enum(['SALES_REPORT', 'INVENTORY_REPORT', 'FINANCIAL_REPORT', 'ANALYTICS_REPORT', 'CUSTOM']).optional(),
    generatedBy: z.string().uuid().optional(),
    fileUrl: z.string().url().optional().nullable(),
    periodStart: z.coerce.date().optional().nullable(),
    periodEnd: z.coerce.date().optional().nullable(),
  }),
};

// POST /reports/generate - CUSTOM reports are manual link entries, so only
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
    type: z.enum(['SALES_REPORT', 'INVENTORY_REPORT', 'FINANCIAL_REPORT', 'ANALYTICS_REPORT', 'CUSTOM']).optional(),
    generatedBy: z.string().uuid().optional(),
  }),
};

module.exports = {
  createSchema: createReportSchema,
  generateSchema: generateReportSchema,
  updateSchema: updateReportSchema,
  idParamSchema: reportIdParamSchema,
  listQuerySchema: listReportQuerySchema,
};
