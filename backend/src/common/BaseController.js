/**
 * RETAILQ - Base Controller Factory
 * Produces the standard 5 CRUD handlers (list/get/create/update/remove)
 * wired to a given service instance, in the exact response shape used
 * by the existing user.controller.js (ApiResponse + asyncHandler).
 * Each module's `<name>.controller.js` calls this once and can still
 * export additional bespoke handlers alongside the generated ones.
 */
const asyncHandler = require('./asyncHandler');
const ApiResponse = require('./ApiResponse');
const { HTTP_STATUS } = require('../config/constants');

function buildCrudController(
  service,
  {
    entityName = 'Record',
    passActorId = false,
    onAfterCreate = null,
    onAfterUpdate = null,
    onAfterDelete = null,
  } = {}
) {
  const list = asyncHandler(async (req, res) => {
    const { data, meta } = await service.list(req.query);
    return res
      .status(HTTP_STATUS.OK)
      .json(new ApiResponse(HTTP_STATUS.OK, data, `${entityName} list fetched successfully`, meta));
  });

  const getOne = asyncHandler(async (req, res) => {
    const record = await service.getById(req.params.id);
    return res
      .status(HTTP_STATUS.OK)
      .json(new ApiResponse(HTTP_STATUS.OK, record, `${entityName} fetched successfully`));
  });

  const create = asyncHandler(async (req, res) => {
    const record = passActorId
      ? await service.create(req.body, req.user?.id || null)
      : await service.create(req.body);
    if (typeof onAfterCreate === 'function') {
      await onAfterCreate(record, req);
    }
    return res
      .status(HTTP_STATUS.CREATED)
      .json(new ApiResponse(HTTP_STATUS.CREATED, record, `${entityName} created successfully`));
  });

  const update = asyncHandler(async (req, res) => {
    const record = passActorId
      ? await service.update(req.params.id, req.body, req.user?.id || null)
      : await service.update(req.params.id, req.body);
    if (typeof onAfterUpdate === 'function') {
      await onAfterUpdate(record, req);
    }
    return res
      .status(HTTP_STATUS.OK)
      .json(new ApiResponse(HTTP_STATUS.OK, record, `${entityName} updated successfully`));
  });

  const remove = asyncHandler(async (req, res) => {
    let existingBefore = null;
    if (typeof onAfterDelete === 'function' && typeof service.getById === 'function') {
      try {
        existingBefore = await service.getById(req.params.id);
      } catch {
        existingBefore = null;
      }
    }
    if (passActorId) {
      await service.remove(req.params.id, req.user?.id || null);
    } else {
      await service.remove(req.params.id);
    }
    if (typeof onAfterDelete === 'function') {
      await onAfterDelete(req.params.id, existingBefore, req);
    }
    return res
      .status(HTTP_STATUS.OK)
      .json(new ApiResponse(HTTP_STATUS.OK, null, `${entityName} deleted successfully`));
  });

  return { list, getOne, create, update, remove };
}

module.exports = buildCrudController;
