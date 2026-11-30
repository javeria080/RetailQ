/**
 * RETAILQ - SaleItem Routes
 * Base path: /api/v1/sale-items
 * Line items are normally created as part of a Sale (see modules/sales).
 * This endpoint set exists for read access and manual ADMIN/MANAGER
 * corrections (e.g. fixing a miskeyed quantity).
 */
const buildCrudRoutes = require('../../common/BaseRoutes');
const { ROLES } = require('../../config/constants');
const controller = require('./sale-items.controller');
const validation = require('./sale-items.validation');

const router = buildCrudRoutes(controller, validation, {
  resource: 'sale-items',
  roles: [ROLES.ADMIN, ROLES.MANAGER],
});

module.exports = router;
