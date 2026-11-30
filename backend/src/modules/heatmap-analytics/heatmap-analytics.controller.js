/**
 * RETAILQ - Heatmap Analytics Controller
 * Base path: /api/v1/heatmap-analytics
 */
const buildCrudController = require('../../common/BaseController');
const service = require('./heatmap-analytics.service');

const crud = buildCrudController(service, { entityName: 'Heatmap Analytics' });
module.exports = crud;
