/**
 * RETAILQ - AI Assistant Routes
 * Base path: /api/v1/ai-assistant
 * Available to every authenticated role — read-only business
 * Q&A is useful to Cashiers too (e.g. "today's sales", "low stock"),
 * matching how dashboard:view is open to all roles.
 */
const express = require('express');
const authenticate = require('../../middlewares/auth.middleware');
const authorize = require('../../middlewares/role.middleware');
const checkPermission = require('../../middlewares/permission.middleware');
const validate = require('../../middlewares/validate.middleware');
const { ROLES } = require('../../config/constants');
const controller = require('./ai-assistant.controller');
const { chatSchema, historyQuerySchema } = require('./ai-assistant.validation');

const router = express.Router();

router.use(authenticate, authorize(ROLES.ADMIN, ROLES.MANAGER, ROLES.CASHIER));

router.post('/chat', checkPermission('ai-assistant:create'), validate(chatSchema), controller.chat);
router.get('/history', checkPermission('ai-assistant:read'), validate(historyQuerySchema), controller.getHistory);
router.delete('/history', checkPermission('ai-assistant:delete'), controller.clearHistory);

module.exports = router;
