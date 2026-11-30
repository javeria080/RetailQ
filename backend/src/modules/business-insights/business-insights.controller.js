/**
 * RETAILQ - Business Insight Controller
 * Base path: /api/v1/business-insights
 */
const buildCrudController = require('../../common/BaseController');
const service = require('./business-insights.service');

const crud = buildCrudController(service, { entityName: 'Business Insight' });
module.exports = crud;
