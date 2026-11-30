/**
 * RETAILQ - Customer Service
 * Business logic for customer management: pagination,
 * search, filtering, sorting and CRUD orchestration via BaseService.
 */
const BaseService = require('../../common/BaseService');
const repository = require('./customers.repository');

const customerService = new BaseService(repository, {
  entityName: 'Customer',
  searchableFields: ['fullName', 'email', 'phone'],
  filterableFields: ['isActive'],
  sortableFields: ['fullName', 'loyaltyPoints', 'createdAt', 'updatedAt'],
  booleanFields: ['isActive'],
});

module.exports = customerService;
