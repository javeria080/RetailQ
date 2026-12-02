/**
 * RETAILQ - Customer Controller
 * Base path: /api/v1/customers
 */
const buildCrudController = require('../../common/BaseController');
const { ROLES } = require('../../config/constants');
const { emitRetailEvent } = require('../notifications/event-notifications.helper');
const service = require('./customers.service');

const crud = buildCrudController(service, {
  entityName: 'Customer',
  onAfterCreate: async (record, req) => {
    await emitRetailEvent({
      actor: req.user,
      action: 'CUSTOMER_CREATED',
      entity: 'Customer',
      entityId: record?.id,
      title: `Customer registered: ${record?.fullName}`,
      message: `${req.user?.fullName || 'User'} registered customer "${record?.fullName}".`,
      type: 'SUCCESS',
      link: '/customers',
      roles: [ROLES.ADMIN, ROLES.MANAGER],
      newValues: { fullName: record?.fullName, email: record?.email, phone: record?.phone },
      ipAddress: req.ip,
    });
  },
  onAfterUpdate: async (record, req) => {
    await emitRetailEvent({
      actor: req.user,
      action: 'CUSTOMER_UPDATED',
      entity: 'Customer',
      entityId: record?.id,
      title: null,
      message: null,
      newValues: { fullName: record?.fullName },
      ipAddress: req.ip,
    });
  },
});
module.exports = crud;
