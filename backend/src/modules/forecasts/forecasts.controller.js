/**
 * RETAILQ - Forecast Controller
 * Base path: /api/v1/forecasts
 */
const buildCrudController = require('../../common/BaseController');
const service = require('./forecasts.service');

const crud = buildCrudController(service, { entityName: 'Forecast' });
module.exports = crud;
