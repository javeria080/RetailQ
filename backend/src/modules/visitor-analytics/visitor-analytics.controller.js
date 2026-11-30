/**
 * RETAILQ - Visitor Analytics Controller
 * Base path: /api/v1/visitor-analytics
 */
const buildCrudController = require('../../common/BaseController');
const service = require('./visitor-analytics.service');

const crud = buildCrudController(service, { entityName: 'Visitor Analytics' });
module.exports = crud;
