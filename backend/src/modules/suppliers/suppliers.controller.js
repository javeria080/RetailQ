/**
 * RETAILQ - Supplier Controller
 * Base path: /api/v1/suppliers
 */
const buildCrudController = require('../../common/BaseController');
const { ROLES } = require('../../config/constants');
const { emitRetailEvent } = require('../notifications/event-notifications.helper');
const service = require('./suppliers.service');

const crud = buildCrudController(service, {
  entityName: 'Supplier',
  onAfterCreate: async (record, req) => {
    await emitRetailEvent({
      actor: req.user,
      action: 'SUPPLIER_CREATED',
      entity: 'Supplier',
      entityId: record?.id,
      title: `Supplier added: ${record?.name}`,
      message: `${req.user?.fullName || 'User'} added supplier "${record?.name}".`,
      type: 'SUCCESS',
      link: '/suppliers',
      roles: [ROLES.ADMIN, ROLES.MANAGER],
      newValues: { name: record?.name, email: record?.email },
      ipAddress: req.ip,
    });
  },
  onAfterUpdate: async (record, req) => {
    await emitRetailEvent({
      actor: req.user,
      action: 'SUPPLIER_UPDATED',
      entity: 'Supplier',
      entityId: record?.id,
      title: null,
      message: null,
      newValues: { name: record?.name },
      ipAddress: req.ip,
    });
  },
});
module.exports = crud;
