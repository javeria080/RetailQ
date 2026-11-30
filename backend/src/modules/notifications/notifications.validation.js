/**
 * RETAILQ - Notification Validation Schemas (Zod)
 */
const { z } = require('zod');

const createNotificationSchema = {
  body: z.object({
    userId: z.string().uuid().optional(),
    title: z.string().min(2).max(200),
    message: z.string().min(2),
    type: z.enum(['INFO', 'WARNING', 'ALERT', 'SUCCESS']).optional(),
    isRead: z.boolean().optional(),
  }),
};

const updateNotificationSchema = {
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    userId: z.string().uuid().optional(),
    title: z.string().min(2).max(200).optional(),
    message: z.string().min(2).optional(),
    type: z.enum(['INFO', 'WARNING', 'ALERT', 'SUCCESS']).optional(),
    isRead: z.boolean().optional(),
  }),
};

const notificationIdParamSchema = {
  params: z.object({ id: z.string().uuid() }),
};

const listNotificationQuerySchema = {
  query: z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    search: z.string().optional(),
    sortBy: z.string().optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
    userId: z.string().uuid().optional(),
    isRead: z.enum(['true', 'false']).optional(),
    type: z.enum(['INFO', 'WARNING', 'ALERT', 'SUCCESS']).optional(),
  }),
};

module.exports = {
  createSchema: createNotificationSchema,
  updateSchema: updateNotificationSchema,
  idParamSchema: notificationIdParamSchema,
  listQuerySchema: listNotificationQuerySchema,
};
