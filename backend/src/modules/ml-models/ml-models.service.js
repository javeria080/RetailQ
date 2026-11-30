/**
 * RETAILQ - ML Model Service
 * Thin BaseService wrapper - the `ml_models` table is small and
 * doesn't need denormalization (no FK to another business entity).
 */
const BaseService = require('../../common/BaseService');
const repository = require('./ml-models.repository');

module.exports = new BaseService(repository, {
  entityName: 'ML Model',
  searchableFields: ['name'],
  filterableFields: ['name', 'status'],
  sortableFields: ['name', 'version', 'trainedAt', 'createdAt', 'updatedAt'],
  defaultSort: { updatedAt: 'desc' },
});
