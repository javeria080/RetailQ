/**
 * RETAILQ - Category Controller
 * Base path: /api/v1/categories
 */
const buildCrudController = require('../../common/BaseController');
const service = require('./categories.service');

const crud = buildCrudController(service, { entityName: 'Category' });
module.exports = crud;
