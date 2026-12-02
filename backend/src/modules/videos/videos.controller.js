/**
 * RETAILQ - Video Controller
 * Base path: /api/v1/videos
 * Standard CRUD (list/getOne/create/update/remove) from
 * buildCrudController, plus the CV Service Foundation upload flow.
 */
const buildCrudController = require('../../common/BaseController');
const asyncHandler = require('../../common/asyncHandler');
const ApiResponse = require('../../common/ApiResponse');
const { HTTP_STATUS, ROLES } = require('../../config/constants');
const { emitRetailEvent } = require('../notifications/event-notifications.helper');
const service = require('./videos.service');

const crud = buildCrudController(service, { entityName: 'Video' });

const upload = asyncHandler(async (req, res) => {
  const record = await service.upload(req.file, req.body);
  return res
    .status(HTTP_STATUS.ACCEPTED)
    .json(
      new ApiResponse(
        HTTP_STATUS.ACCEPTED,
        record,
        'Video uploaded and accepted for processing. Poll GET /videos/:id/refresh-status for progress.'
      )
    );
});

const refreshStatus = asyncHandler(async (req, res) => {
  const record = await service.refreshStatus(req.params.id);
  return res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, record, 'Video status refreshed successfully'));
});

const getResult = asyncHandler(async (req, res) => {
  const result = await service.getProcessingResult(req.params.id);
  return res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, result, 'Video processing result fetched successfully'));
});

const syncAnalytics = asyncHandler(async (req, res) => {
  const summary = await service.syncAnalytics(req.params.id);
  return res
    .status(HTTP_STATUS.OK)
    .json(new ApiResponse(HTTP_STATUS.OK, summary, 'CV analytics synced to the dashboard successfully'));
});

const getPreviewFrame = asyncHandler(async (req, res) => {
  const imageBuffer = await service.getPreviewFrame(req.params.id);
  if (!imageBuffer) {
    res.setHeader('X-Preview-Available', 'false');
    return res.status(HTTP_STATUS.NO_CONTENT).end();
  }
  res.setHeader('Content-Type', 'image/jpeg');
  res.setHeader('Cache-Control', 'private, max-age=300');
  return res.status(HTTP_STATUS.OK).send(imageBuffer);
});

const listCameras = asyncHandler(async (_req, res) => {
  const rows = await service.listCameras();
  return res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, rows, 'Cameras fetched successfully'));
});

const createCamera = asyncHandler(async (req, res) => {
  const created = await service.createCamera(req.body, req.user?.id || null);
  await emitRetailEvent({
    actor: req.user,
    action: 'CAMERA_CONNECTED',
    entity: 'CameraSource',
    entityId: created?.id,
    title: `Camera connected: ${created?.name}`,
    message: `${req.user?.fullName || 'User'} configured camera "${created?.name}" (${created?.sourceType}).`,
    type: 'SUCCESS',
    link: '/videos',
    roles: [ROLES.ADMIN, ROLES.MANAGER],
    ipAddress: req.ip,
  });
  return res.status(HTTP_STATUS.CREATED).json(new ApiResponse(HTTP_STATUS.CREATED, created, 'Camera saved successfully'));
});

const updateCamera = asyncHandler(async (req, res) => {
  const updated = await service.updateCamera(req.params.cameraId, req.body);
  return res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, updated, 'Camera updated successfully'));
});

const deleteCamera = asyncHandler(async (req, res) => {
  await service.deleteCamera(req.params.cameraId);
  await emitRetailEvent({
    actor: req.user,
    action: 'CAMERA_DISCONNECTED',
    entity: 'CameraSource',
    entityId: req.params.cameraId,
    title: 'Camera removed',
    message: `${req.user?.fullName || 'User'} disconnected/removed a live camera source.`,
    type: 'WARNING',
    link: '/videos',
    roles: [ROLES.ADMIN, ROLES.MANAGER],
    ipAddress: req.ip,
  });
  return res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, null, 'Camera deleted successfully'));
});

const testCamera = asyncHandler(async (req, res) => {
  const result = await service.testCameraConnection(req.body);
  return res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, result, result.message || 'Camera test completed'));
});

const startStream = asyncHandler(async (req, res) => {
  const result = await service.startLiveStream(req.body);
  await emitRetailEvent({
    actor: req.user,
    action: 'CAMERA_STREAM_STARTED',
    entity: 'CameraSource',
    entityId: result?.video?.id || null,
    title: `Live stream started: ${result?.video?.title || 'Camera'}`,
    message: `${req.user?.fullName || 'User'} started live CCTV stream analysis.`,
    type: 'INFO',
    link: '/videos',
    roles: [ROLES.ADMIN, ROLES.MANAGER],
    ipAddress: req.ip,
  });
  return res.status(HTTP_STATUS.ACCEPTED).json(new ApiResponse(HTTP_STATUS.ACCEPTED, result, 'Live stream analysis started'));
});

const stopStream = asyncHandler(async (req, res) => {
  const result = await service.stopLiveStream();
  await emitRetailEvent({
    actor: req.user,
    action: 'CAMERA_STREAM_STOPPED',
    entity: 'CameraSource',
    entityId: result?.video?.id || null,
    title: `Live stream disconnected: ${result?.video?.title || 'Camera'}`,
    message: `${req.user?.fullName || 'User'} stopped the active live camera stream.`,
    type: 'INFO',
    link: '/videos',
    roles: [ROLES.ADMIN, ROLES.MANAGER],
    ipAddress: req.ip,
  });
  return res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, result, 'Live stream stopped'));
});

const streamStatus = asyncHandler(async (_req, res) => {
  const result = await service.getLiveStreamStatus();
  return res.status(HTTP_STATUS.OK).json(new ApiResponse(HTTP_STATUS.OK, result, 'Live stream status fetched'));
});

const webcamCapture = asyncHandler(async (req, res) => {
  const record = await service.analyzeWebcamCapture(req.body);
  return res.status(HTTP_STATUS.CREATED).json(new ApiResponse(HTTP_STATUS.CREATED, record, 'Webcam frames analyzed successfully'));
});

module.exports = {
  ...crud,
  upload,
  refreshStatus,
  getResult,
  syncAnalytics,
  getPreviewFrame,
  listCameras,
  createCamera,
  updateCamera,
  deleteCamera,
  testCamera,
  startStream,
  stopStream,
  streamStatus,
  webcamCapture,
};
