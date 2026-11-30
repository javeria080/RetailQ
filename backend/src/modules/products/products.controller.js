/**
 * RETAILQ - Product Controller
 * Base path: /api/v1/products
 */
const buildCrudController = require('../../common/BaseController');
const service = require('./products.service');

const crud = buildCrudController(service, { entityName: 'Product' });
module.exports = crud;
