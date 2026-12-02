/**
 * RETAILQ - Product Validation Schemas (Zod)
 */
const { z } = require('zod');
const { optionalNullableString, optionalTrimmedString, optionalNullableUuid } = require('../../common/utils/validation.util');

function isValidImageUrlOrPath(val) {
  if (val === null || val === undefined || val === '') return true;
  if (/^\/api\/v1\/products\/images\/[0-9a-fA-F-]{36}\.(png|jpg|jpeg|webp|gif)$/i.test(val)) return true;
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const imageUrlSchema = optionalNullableString(
  z
    .string()
    .max(500)
    .refine(isValidImageUrlOrPath, { message: 'Must be a valid http(s) URL or uploaded product image' })
);

const optionalSkuSchema = optionalTrimmedString(
  z
    .string()
    .min(2, 'SKU must be at least 2 characters')
    .max(100)
    .transform((s) => s.toUpperCase())
);

const createProductSchema = {
  body: z.object({
    sku: optionalSkuSchema,
    name: z.string().trim().min(2, 'Product name must be at least 2 characters').max(200),
    description: optionalNullableString(z.string().max(2000)),
    barcode: optionalNullableString(z.string().max(100)),
    imageUrl: imageUrlSchema,
    unit: optionalTrimmedString(z.string().max(30)),
    costPrice: z.coerce.number().nonnegative('Cost price cannot be negative'),
    unitPrice: z.coerce.number().nonnegative('Selling price cannot be negative'),
    taxRate: z.coerce.number().min(0, 'Tax rate cannot be negative').max(100).optional(),
    categoryId: optionalNullableUuid('Invalid category selection'),
    supplierId: optionalNullableUuid('Invalid supplier selection'),
    isActive: z.boolean().optional(),
  }),
};

const updateProductSchema = {
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    sku: optionalSkuSchema,
    name: z.string().trim().min(2, 'Product name must be at least 2 characters').max(200).optional(),
    description: optionalNullableString(z.string().max(2000)),
    barcode: optionalNullableString(z.string().max(100)),
    imageUrl: imageUrlSchema,
    unit: optionalTrimmedString(z.string().max(30)),
    costPrice: z.coerce.number().nonnegative('Cost price cannot be negative').optional(),
    unitPrice: z.coerce.number().nonnegative('Selling price cannot be negative').optional(),
    taxRate: z.coerce.number().min(0, 'Tax rate cannot be negative').max(100).optional(),
    categoryId: optionalNullableUuid('Invalid category selection'),
    supplierId: optionalNullableUuid('Invalid supplier selection'),
    isActive: z.boolean().optional(),
  }),
};

const productIdParamSchema = {
  params: z.object({ id: z.string().uuid() }),
};

const listProductQuerySchema = {
  query: z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    search: z.string().optional(),
    sortBy: z.string().optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
    isActive: z.enum(['true', 'false']).optional(),
    categoryId: z.string().uuid().optional(),
    supplierId: z.string().uuid().optional(),
  }),
};

module.exports = {
  createSchema: createProductSchema,
  updateSchema: updateProductSchema,
  idParamSchema: productIdParamSchema,
  listQuerySchema: listProductQuerySchema,
};
