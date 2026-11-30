/**
 * RETAILQ - Customer Controller
 * Base path: /api/v1/customers
 */
const buildCrudController = require('../../common/BaseController');
const service = require('./customers.service');

const crud = buildCrudController(service, { entityName: 'Customer' });
module.exports = crud;
