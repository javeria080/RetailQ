/**
 * RETAILQ - Audit Log Validation Schemas (Zod)
 * Read-only module: list + get-by-id only.
 */
const { z } = require('zod');

const auditLogIdParamSchema = {
  params: z.object({ id: z.string().uuid() }),
};

const listAuditLogQuerySchema = {
  query: z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    search: z.string().optional(),
    sortBy: z.string().optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
    userId: z.string().uuid().optional(),
    action: z.string().max(100).optional(),
    entity: z.string().max(100).optional(),
    from: z.string().datetime({ offset: true }).optional().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
    to: z.string().datetime({ offset: true }).optional().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  }),
};

module.exports = {
  idParamSchema: auditLogIdParamSchema,
  listQuerySchema: listAuditLogQuerySchema,
};
