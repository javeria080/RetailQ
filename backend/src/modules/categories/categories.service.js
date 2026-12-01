/**
 * RETAILQ - Category Service
 * Business logic for category management: pagination,
 * search, filtering, sorting and CRUD orchestration via BaseService.
 */
const BaseService = require('../../common/BaseService');
const repository = require('./categories.repository');

const categoryService = new BaseService(repository, {
  entityName: 'Category',
  searchableFields: ['name', 'description'],
  filterableFields: ['isActive', 'parentId'],
  sortableFields: ['name', 'createdAt', 'updatedAt'],
  include: { parent: { select: { id: true, name: true } } },
  booleanFields: ['isActive'],
});

module.exports = categoryService;
