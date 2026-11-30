/**
 * RETAILQ - SaleItem Controller
 * Base path: /api/v1/sale-items
 */
const buildCrudController = require('../../common/BaseController');
const service = require('./sale-items.service');

module.exports = buildCrudController(service, { entityName: 'Sale Item' });
