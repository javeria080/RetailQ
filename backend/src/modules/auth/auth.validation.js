/**
 * RETAILQ - Auth Module Validation Schemas (Zod)
 */
const { z } = require('zod');

const registerSchema = {
  body: z.object({
    fullName: z.string().min(3, 'Full name must be at least 3 characters').max(120),
    email: z.string().email('Invalid email address'),
    phone: z.string().min(7).max(20).optional(),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .regex(/[A-Z]/, 'Password must contain an uppercase letter')
      .regex(/[0-9]/, 'Password must contain a number'),
    role: z.enum(['ADMIN', 'MANAGER', 'CASHIER']).optional(),
  }),
};

const loginSchema = {
  body: z.object({
    email: z.string().trim().toLowerCase().email('Invalid email address'),
    password: z.string().min(1, 'Password is required'),
  }),
};

const refreshTokenSchema = {
  body: z.object({
    refreshToken: z.string().optional(),
  }),
};

const changePasswordSchema = {
  body: z.object({
    currentPassword: z.string().min(1),
    newPassword: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .regex(/[A-Z]/, 'Password must contain an uppercase letter')
      .regex(/[0-9]/, 'Password must contain a number'),
  }),
};

const forgotPasswordSchema = {
  body: z.object({
    email: z.string().email('Invalid email address'),
  }),
};

const resetPasswordSchema = {
  body: z.object({
    token: z.string().min(10, 'A valid reset token is required'),
    newPassword: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .regex(/[A-Z]/, 'Password must contain an uppercase letter')
      .regex(/[0-9]/, 'Password must contain a number'),
  }),
};

module.exports = {
  registerSchema,
  loginSchema,
  refreshTokenSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
};
