/**
 * RETAILQ - User Module Validation Schemas (Zod)
 */
const { z } = require('zod');
const { optionalNullableString } = require('../../common/utils/validation.util');

const createUserSchema = {
  body: z.object({
    fullName: z.string().trim().min(3, 'Full name must be at least 3 characters').max(120),
    email: z.string().trim().email('Enter a valid email address'),
    phone: optionalNullableString(z.string().min(7, 'Phone must be at least 7 characters').max(20)),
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
    fullName: z.string().trim().min(3, 'Full name must be at least 3 characters').max(120).optional(),
    phone: optionalNullableString(z.string().min(7, 'Phone must be at least 7 characters').max(20)),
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
