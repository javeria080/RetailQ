/**
 * RETAILQ - ML Model Controller
 * Base path: /api/v1/ml-models
 */
const buildCrudController = require('../../common/BaseController');
const service = require('./ml-models.service');

const { list, getOne } = buildCrudController(service, { entityName: 'ML Model' });

module.exports = { list, getOne };
