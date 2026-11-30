/**
 * RETAILQ - Supplier Controller
 * Base path: /api/v1/suppliers
 */
const buildCrudController = require('../../common/BaseController');
const service = require('./suppliers.service');

const crud = buildCrudController(service, { entityName: 'Supplier' });
module.exports = crud;
