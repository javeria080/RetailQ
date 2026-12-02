/**
 * RETAILQ - SaleItem Controller
 * Base path: /api/v1/sale-items
 */
const buildCrudController = require('../../common/BaseController');
const { ROLES } = require('../../config/constants');
const { emitRetailEvent } = require('../notifications/event-notifications.helper');
const service = require('./sale-items.service');

module.exports = buildCrudController(service, {
  entityName: 'Sale Item',
  passActorId: true,
  onAfterCreate: async (record, req) => {
    await emitRetailEvent({
      actor: req.user,
      action: 'SALE_ITEM_ADDED',
      entity: 'SaleItem',
      entityId: record?.id,
      title: `Line item added to ${record?.invoiceNumber || 'sale'}`,
      message: `${req.user?.fullName || 'User'} added ${record?.product?.name || 'item'} (x${record?.quantity}) to ${record?.invoiceNumber || 'sale'}.`,
      type: 'INFO',
      link: '/sale-items',
      roles: [ROLES.ADMIN, ROLES.MANAGER],
      ipAddress: req.ip,
    });
  },
  onAfterUpdate: async (record, req) => {
    await emitRetailEvent({
      actor: req.user,
      action: 'SALE_ITEM_UPDATED',
      entity: 'SaleItem',
      entityId: record?.id,
      title: `Line item updated on ${record?.invoiceNumber || 'sale'}`,
      message: `${req.user?.fullName || 'User'} updated ${record?.product?.name || 'item'} (qty: ${record?.quantity}) on ${record?.invoiceNumber || 'sale'}.`,
      type: 'INFO',
      link: '/sale-items',
      roles: [ROLES.ADMIN, ROLES.MANAGER],
      ipAddress: req.ip,
    });
  },
  onAfterDelete: async (id, existingBefore, req) => {
    await emitRetailEvent({
      actor: req.user,
      action: 'SALE_ITEM_DELETED',
      entity: 'SaleItem',
      entityId: id,
      title: `Line item removed from ${existingBefore?.invoiceNumber || 'sale'}`,
      message: `${req.user?.fullName || 'User'} removed ${existingBefore?.product?.name || 'an item'} from ${existingBefore?.invoiceNumber || 'sale'}.`,
      type: 'WARNING',
      link: '/sale-items',
      roles: [ROLES.ADMIN, ROLES.MANAGER],
      ipAddress: req.ip,
    });
  },
});
