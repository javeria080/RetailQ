/**
 * RETAILQ - Queue Analytics Controller
 * Base path: /api/v1/queue-analytics
 */
const buildCrudController = require('../../common/BaseController');
const service = require('./queue-analytics.service');

const crud = buildCrudController(service, { entityName: 'Queue Analytics' });
module.exports = crud;
