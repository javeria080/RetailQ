/**
 * RETAILQ - Category Validation Schemas (Zod)
 */
const { z } = require('zod');
const { optionalNullableString, optionalNullableUuid } = require('../../common/utils/validation.util');

const createCategorySchema = {
  body: z.object({
    name: z.string().trim().min(2, 'Category name must be at least 2 characters').max(150),
    description: optionalNullableString(z.string().max(1000)),
    parentId: optionalNullableUuid('Invalid parent category selection'),
    isActive: z.boolean().optional(),
  }),
};

const updateCategorySchema = {
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    name: z.string().trim().min(2, 'Category name must be at least 2 characters').max(150).optional(),
    description: optionalNullableString(z.string().max(1000)),
    parentId: optionalNullableUuid('Invalid parent category selection'),
    isActive: z.boolean().optional(),
  }),
};

const categoryIdParamSchema = {
  params: z.object({ id: z.string().uuid() }),
};

const listCategoryQuerySchema = {
  query: z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    search: z.string().optional(),
    sortBy: z.string().optional(),
    sortOrder: z.enum(['asc', 'desc']).optional(),
    isActive: z.enum(['true', 'false']).optional(),
    parentId: z.string().uuid().optional(),
  }),
};

module.exports = {
  createSchema: createCategorySchema,
  updateSchema: updateCategorySchema,
  idParamSchema: categoryIdParamSchema,
  listQuerySchema: listCategoryQuerySchema,
};
