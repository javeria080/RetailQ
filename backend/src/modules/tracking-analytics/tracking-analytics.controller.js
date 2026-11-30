/**
 * RETAILQ - Tracking Analytics Controller
 * Base path: /api/v1/tracking-analytics
 */
const buildCrudController = require('../../common/BaseController');
const service = require('./tracking-analytics.service');

const crud = buildCrudController(service, { entityName: 'Tracking Analytics' });
module.exports = crud;
