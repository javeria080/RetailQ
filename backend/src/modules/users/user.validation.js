/**
 * RETAILQ - User Module Validation Schemas (Zod)
 */
const { z } = require('zod');

const createUserSchema = {
  body: z.object({
    fullName: z.string().min(3).max(120),
    email: z.string().email(),
    phone: z.string().min(7).max(20).optional(),
    password: z
      .string()
      .min(8)
      .regex(/[A-Z]/, 'Password must contain an uppercase letter')
      .regex(/[0-9]/, 'Password must contain a number'),
    role: z.enum(['ADMIN', 'MANAGER', 'CASHIER']),
  }),
};

const updateUserSchema = {
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    fullName: z.string().min(3).max(120).optional(),
    phone: z.string().min(7).max(20).optional(),
    role: z.enum(['ADMIN', 'MANAGER', 'CASHIER']).optional(),
    status: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED']).optional(),
  }),
};

const userIdParamSchema = {
  params: z.object({ id: z.string().uuid() }),
};

const listUsersQuerySchema = {
  query: z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    role: z.enum(['ADMIN', 'MANAGER', 'CASHIER']).optional(),
    status: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED']).optional(),
    search: z.string().optional(),
  }),
};

module.exports = {
  createUserSchema,
  updateUserSchema,
  userIdParamSchema,
  listUsersQuerySchema,
};
