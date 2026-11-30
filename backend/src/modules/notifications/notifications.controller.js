/**
 * RETAILQ - Notification Controller
 * Base path: /api/v1/notifications
 *
 * Notifications are PERSONAL: now that the app creates real alerts
 * (low stock, critical anomalies, import/video outcomes), a user may only
 * list, read, edit or delete notifications addressed to THEM.
 *   - the list is always scoped to the caller's own notifications;
 *     only an ADMIN may pass `?userId=` to look at someone else's
 *   - reading/updating/deleting another user's notification answers
 *     404 (not 403) so its existence isn't revealed; an ADMIN may manage any
 *   - a non-admin cannot re-address a notification to another user
 */
const asyncHandler = require('../../common/asyncHandler');
const ApiError = require('../../common/ApiError');
const ApiResponse = require('../../common/ApiResponse');
const { HTTP_STATUS, ROLES } = require('../../config/constants');
const service = require('./notifications.service');

const isAdmin = (req) => req.user.role === ROLES.ADMIN;

/** Loads the notification, hiding it (404) from users it isn't addressed to. */
async function loadAccessible(req) {
  const record = await service.getById(req.params.id);
  if (!isAdmin(req) && record.userId !== req.user.id) {
    throw ApiError.notFound('Notification not found');
  }
  return record;
}

const list = asyncHandler(async (req, res) => {
  const query = { ...req.query };
  if (!isAdmin(req) || !query.userId) query.userId = req.user.id;

  const { data, meta } = await service.list(query);
  return res
    .status(HTTP_STATUS.OK)
    .json(new ApiResponse(HTTP_STATUS.OK, data, 'Notification list fetched successfully', meta));
});

const getOne = asyncHandler(async (req, res) => {
  const record = await loadAccessible(req);
  return res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, record, 'Notification fetched successfully'));
});

const create = asyncHandler(async (req, res) => {
  const payload = { ...req.body };
  if (!isAdmin(req) || !payload.userId) payload.userId = req.user.id;

  const record = await service.create(payload);
  return res
    .status(HTTP_STATUS.CREATED)
    .json(new ApiResponse(HTTP_STATUS.CREATED, record, 'Notification created successfully'));
});

const update = asyncHandler(async (req, res) => {
  await loadAccessible(req);

  const payload = { ...req.body };
  if (!isAdmin(req)) delete payload.userId;

  const record = await service.update(req.params.id, payload);
  return res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, record, 'Notification updated successfully'));
});

const remove = asyncHandler(async (req, res) => {
  await loadAccessible(req);
  await service.remove(req.params.id);
  return res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, null, 'Notification deleted successfully'));
});

module.exports = { list, getOne, create, update, remove };
