/**
 * RETAILQ - AI Insights Routes
 * Base path: /api/v1/ai-insights
 *
 * POST /ai-insights/train/:model  - trigger one AI job
 *   :model in ['sales-forecast', 'inventory', 'segmentation', 'recommendations', 'anomalies', 'insights']
 * POST /ai-insights/train-all     - start every AI job in sequence as a background job (202 + job id)
 * GET  /ai-insights/jobs/:jobId   - poll a train-all job's progress / results
 * GET  /ai-insights/summary       - combined read for the AI Insights dashboard widget
 */
const express = require('express');
const authenticate = require('../../middlewares/auth.middleware');
const authorize = require('../../middlewares/role.middleware');
const checkPermission = require('../../middlewares/permission.middleware');
const validate = require('../../middlewares/validate.middleware');
const { ROLES } = require('../../config/constants');
const controller = require('./ai-insights.controller');
const validation = require('./ai-insights.validation');

const router = express.Router();

router.use(authenticate);

router.get(
  '/summary',
  authorize(ROLES.ADMIN, ROLES.MANAGER),
  checkPermission('ai-insights:read'),
  controller.summary
);

router.post(
  '/train-all',
  authorize(ROLES.ADMIN, ROLES.MANAGER),
  checkPermission('ai-insights:update'),
  validate(validation.trainAllSchema),
  controller.trainAll
);

router.get(
  '/jobs/:jobId',
  authorize(ROLES.ADMIN, ROLES.MANAGER),
  checkPermission('ai-insights:update'),
  validate(validation.jobIdParamSchema),
  controller.getJob
);

router.post(
  '/train/:model',
  authorize(ROLES.ADMIN, ROLES.MANAGER),
  checkPermission('ai-insights:update'),
  validate(validation.trainModelSchema),
  controller.train
);

module.exports = router;
