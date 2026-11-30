/**
 * RETAILQ - Dashboard Routes
 * Base path: /api/v1/dashboard
 * Read-only, available to every authenticated role (dashboard:view
 * is already granted to ADMIN/MANAGER/CASHIER in the base RBAC seed).
 */
const express = require('express');
const authenticate = require('../../middlewares/auth.middleware');
const checkPermission = require('../../middlewares/permission.middleware');
const dashboardController = require('./dashboard.controller');

const router = express.Router();

router.get('/stats', authenticate, checkPermission('dashboard:view'), dashboardController.getStats);

module.exports = router;
