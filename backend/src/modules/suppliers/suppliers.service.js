/**
 * RETAILQ - Supplier Service
 * Business logic for supplier management: pagination,
 * search, filtering, sorting and CRUD orchestration via BaseService.
 */
const BaseService = require('../../common/BaseService');
const repository = require('./suppliers.repository');

const supplierService = new BaseService(repository, {
  entityName: 'Supplier',
  searchableFields: ['name', 'contactPerson', 'email', 'phone'],
  filterableFields: ['isActive'],
  sortableFields: ['name', 'createdAt', 'updatedAt'],
  booleanFields: ['isActive'],
});

module.exports = supplierService;
