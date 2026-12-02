/**
 * RETAILQ - Video Service
 * Business logic for video management: pagination, search, filtering,
 * sorting and CRUD orchestration via BaseService, plus the full CCTV
 * pipeline:
 *   - upload(): streams a file to the cv-service, creates a `videos`
 *     row with status PROCESSING and whatever metadata the cv-service
 *     returned synchronously (duration/fps/resolution).
 *   - refreshStatus(): polls the cv-service for the latest job status
 *     and syncs it onto the `videos` row (sync-on-read - no webhook
 *     needed).
 *   - getProcessingResult(): once PROCESSED, fetches the full result
 *     (frame extraction summary + YOLO analytics) from the cv-service
 *     for the detail view.
 *   - syncAnalytics(): writes the cv-service's YOLO tracking/zone/
 *     heatmap/queue analytics into VisitorAnalytics/HeatmapAnalytics/
 *     QueueAnalytics/TrackingAnalytics - the actual
 *     "CCTV Video -> Dashboard" integration link.
 */
const fs = require('fs');
const BaseService = require('../../common/BaseService');
const repository = require('./videos.repository');
const cvClient = require('./cv.client');
const { encryptSecret, decryptSecret, redactStreamUrl, sanitizeCamera } = require('./camera.crypto');
const ApiError = require('../../common/ApiError');
const logger = require('../../config/logger');
const { prisma } = require('../../config/db');
const { ROLES } = require('../../config/constants');
const notificationService = require('../notifications/notifications.service');

const videoService = new BaseService(repository, {
  entityName: 'Video',
  searchableFields: ['title', 'cameraLocation'],
  filterableFields: ['status'],
  sortableFields: ['title', 'recordedAt', 'createdAt'],
  beforeDelete: async (id, existing) => {
    if (existing.cvJobId) {
      await cvClient.deleteJob(existing.cvJobId);
    }
    await prisma.$transaction([
      prisma.visitorAnalytics.deleteMany({ where: { videoId: id } }),
      prisma.heatmapAnalytics.deleteMany({ where: { videoId: id } }),
      prisma.queueAnalytics.deleteMany({ where: { videoId: id } }),
      prisma.trackingAnalytics.deleteMany({ where: { videoId: id } }),
    ]);
  },
});

/** Maps a cv-service job payload's `metadata` block onto `videos` columns. */
function metadataToVideoFields(job) {
  const metadata = job.metadata || {};
  return {
    durationSeconds: metadata.durationSeconds != null ? Math.round(metadata.durationSeconds) : null,
    fps: metadata.fps ?? null,
    frameWidth: metadata.width ?? null,
    frameHeight: metadata.height ?? null,
    frameCount: metadata.frameCount ?? null,
  };
}

/**
 * Handles a multipart video upload already saved to a temp path by
 * videoUpload.middleware.js: forwards it to the cv-service, creates
 * the `videos` row, and always cleans up the temp file.
 * @param {Express.Multer.File} file
 * @param {{ title?: string, cameraLocation?: string, recordedAt?: string }} fields
 */
async function upload(file, fields = {}) {
  try {
    let parsedZones = null;
    if (fields.zones) {
      try {
        parsedZones = typeof fields.zones === 'string' ? JSON.parse(fields.zones) : fields.zones;
      } catch {
        throw ApiError.badRequest('Invalid zones JSON configuration');
      }
    }

    let parsedLine = null;
    if (fields.lineConfig) {
      try {
        parsedLine = typeof fields.lineConfig === 'string' ? JSON.parse(fields.lineConfig) : fields.lineConfig;
      } catch {
        throw ApiError.badRequest('Invalid lineConfig JSON configuration');
      }
    }

    const job = await cvClient.uploadVideo(file.path, file.originalname, file.mimetype, parsedZones, parsedLine);

    const record = await repository.create({
      title: fields.title?.trim() || file.originalname,
      sourceUrl: `cv-service://${job.jobId}`,
      sourceType: 'UPLOAD',
      cameraLocation: fields.cameraLocation || null,
      recordedAt: fields.recordedAt ? new Date(fields.recordedAt) : new Date(),
      status: job.status, // PROCESSING
      cvJobId: job.jobId,
      originalFileName: job.originalFileName,
      fileSizeMb: job.fileSizeMb,
      processingStage: job.stage,
      progress: job.progress ?? 0,
      zonesConfig: parsedZones || undefined,
      lineConfig: parsedLine || undefined,
      ...metadataToVideoFields(job),
    });

    return record;
  } finally {
    fs.unlink(file.path, (err) => {
      if (err) logger.warn(`[videos.service] failed to clean up temp upload ${file.path}: ${err.message}`);
    });
  }
}

/** Polls the cv-service for the latest status of a video's processing job and syncs it locally. */
async function refreshStatus(id) {
  const existing = await repository.findById(id);
  if (!existing) throw ApiError.notFound('Video not found');
  if (!existing.cvJobId) {
    // Manually-registered video (no upload) - nothing to poll.
    return existing;
  }

  let job;
  try {
    job = await cvClient.getJobStatus(existing.cvJobId);
  } catch (err) {
    // If cv-service no longer has this job (404), mark FAILED so it never stays stuck on PROCESSING.
    if (err.statusCode === 404 && existing.status === 'PROCESSING') {
      const failed = await repository.update(id, {
        status: 'FAILED',
        processingStage: 'failed',
        processingError: err.message || 'CV processing job was not found on CV service',
      });
      await notifyVideoTerminalState(existing, failed);
      return failed;
    }
    throw err;
  }

  const updated = await repository.update(id, {
    status: job.status,
    processingStage: job.stage,
    processingError: job.errorMessage || null,
    progress: job.progress ?? existing.progress,
    framesExtracted: job.frames?.framesExtracted ?? existing.framesExtracted,
    ...(job.metadata ? metadataToVideoFields(job) : {}),
  });

  // Automatically sync CV analytics into VisitorAnalytics/HeatmapAnalytics/
  // QueueAnalytics/TrackingAnalytics when processing finishes so the dashboard
  // and analytics pages reflect results without requiring a separate manual call.
  if (updated.status === 'PROCESSED' && existing.status !== 'PROCESSED') {
    try {
      await syncAnalytics(id);
    } catch (err) {
      logger.warn(`[videos.service] auto syncAnalytics failed for video ${id}: ${err.message}`);
    }
  }

  // Status is synced on read (polling), so this is where a video first
  // reaches PROCESSED/FAILED. Notify only on that transition - repeated
  // polls of an already-finished video stay silent.
  await notifyVideoTerminalState(existing, updated);

  return updated;
}

/**
 * Syncs any PROCESSING videos in the current page with cv-service on read.
 * Keeps `VideosPage` polling (`GET /videos`) up to date even when no client
 * explicitly invokes `POST /videos/:id/refresh-status`.
 */
const originalList = videoService.list.bind(videoService);
videoService.list = async function listWithStatusSync(query) {
  const result = await originalList(query);
  if (!Array.isArray(result?.data) || !result.data.length) return result;

  const processingRows = result.data.filter((v) => v.status === 'PROCESSING' && v.cvJobId);
  if (!processingRows.length) return result;

  const refreshedById = new Map();
  await Promise.all(
    processingRows.map(async (row) => {
      try {
        const updated = await refreshStatus(row.id);
        refreshedById.set(row.id, updated);
      } catch (err) {
        logger.warn(`[videos.service] background refreshStatus failed for video ${row.id}: ${err.message}`);
      }
    })
  );

  if (refreshedById.size > 0) {
    result.data = result.data.map((row) => refreshedById.get(row.id) || row);
  }
  return result;
};

/** Tells ADMIN + MANAGER users when a video's processing first finishes or fails (failure-safe). */
async function notifyVideoTerminalState(before, after) {
  const becameTerminal =
    before.status !== after.status && (after.status === 'PROCESSED' || after.status === 'FAILED');
  if (!becameTerminal) return 0;

  const label = after.title || after.originalFileName || 'Uploaded video';
  if (after.status === 'PROCESSED') {
    return notificationService.notifyRoles([ROLES.ADMIN, ROLES.MANAGER], {
      title: `Video processed: ${label}`,
      message: `"${label}" finished processing. Its analytics are ready to sync to the dashboard.`,
      type: 'SUCCESS',
      link: '/videos',
    });
  }
  return notificationService.notifyRoles([ROLES.ADMIN, ROLES.MANAGER], {
    title: `Video processing failed: ${label}`,
    message: `"${label}" could not be processed${after.processingError ? `: ${after.processingError}` : '.'}`,
    type: 'ALERT',
    link: '/videos',
  });
}

/** Reconstructs CV job analytics payload from synced MySQL tables if cv-service job JSON was purged/restarted. */
async function buildDatabaseFallbackResult(existing) {
  const [visitors, zones, queues, tracks] = await Promise.all([
    prisma.visitorAnalytics.findMany({ where: { videoId: existing.id }, orderBy: { date: 'desc' } }),
    prisma.heatmapAnalytics.findMany({ where: { videoId: existing.id }, orderBy: { intensityScore: 'desc' } }),
    prisma.queueAnalytics.findMany({ where: { videoId: existing.id }, orderBy: { date: 'desc' } }),
    prisma.trackingAnalytics.findMany({ where: { videoId: existing.id }, orderBy: { enteredAt: 'asc' }, take: 200 }),
  ]);

  const v = visitors[0] || null;
  const q = queues[0] || null;
  const hasAny = Boolean(v || zones.length || q || tracks.length || existing.heatmapGrid);
  if (!hasAny) {
    throw ApiError.notFound(`Processing job '${existing.cvJobId}' was not found and no synced analytics exist yet`);
  }

  return {
    jobId: existing.cvJobId,
    status: existing.status,
    stage: existing.processingStage || 'completed',
    metadata: {
      durationSeconds: existing.durationSeconds,
      fps: existing.fps,
      width: existing.frameWidth,
      height: existing.frameHeight,
      frameCount: existing.frameCount,
    },
    frames: {
      framesExtracted: existing.framesExtracted ?? existing.frameCount ?? null,
    },
    analytics: {
      available: true,
      source: 'database',
      totalVisitors: v?.totalVisitors ?? tracks.length,
      newVisitors: v?.newVisitors ?? v?.totalVisitors ?? tracks.length,
      returningVisitors: v?.returningVisitors ?? 0,
      avgDwellTimeSeconds: v?.avgDwellTimeSeconds ?? 0,
      trafficLevel: existing.trafficLevel || null,
      peakTrafficWindow: existing.peakTrafficWindow || null,
      mostActiveZone: existing.mostActiveZone || zones[0]?.zoneName || null,
      processedFrames: existing.framesExtracted ?? existing.frameCount ?? null,
      heatmapGrid: existing.heatmapGrid || null,
      inCount: existing.inCount ?? null,
      outCount: existing.outCount ?? null,
      lineConfig: existing.lineConfig || null,
      zones: zones.map((z) => ({
        zoneName: z.zoneName,
        intensityScore: Number(z.intensityScore),
        avgDwellSeconds: z.avgDwellSeconds != null ? Number(z.avgDwellSeconds) : null,
      })),
      queue: q
        ? {
            zoneName: q.queueName,
            avgWaitTimeSeconds: q.avgWaitTimeSeconds,
            maxQueueLength: q.maxQueueLength,
          }
        : null,
      tracks: tracks.map((t) => ({
        trackId: t.trackId,
        objectType: t.objectType,
        path: Array.isArray(t.path) ? t.path : t.path?.points || [],
        dwellSeconds: t.dwellSeconds != null ? Number(t.dwellSeconds) : null,
        zonesVisited:
          typeof t.zonesVisited === 'string'
            ? t.zonesVisited
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
            : Array.isArray(t.zonesVisited)
              ? t.zonesVisited
              : [],
        enteredAt: t.enteredAt,
        exitedAt: t.exitedAt,
      })),
    },
  };
}

/** Fetches the full cv-service result (frame extraction + analytics) for a PROCESSED video, falling back to MySQL tables if the cv-service cache was cleared. */
async function getProcessingResult(id) {
  const existing = await repository.findById(id);
  if (!existing) throw ApiError.notFound('Video not found');
  if (!existing.cvJobId) {
    throw ApiError.badRequest('This video was registered manually and has no cv-service processing result');
  }

  try {
    const job = await cvClient.getJobResult(existing.cvJobId);
    return { video: existing, job };
  } catch (err) {
    if (err.statusCode === 404 || err.statusCode === 502) {
      const fallbackJob = await buildDatabaseFallbackResult(existing);
      return { video: existing, job: fallbackJob, fromDatabaseCache: true };
    }
    throw err;
  }
}

/**
 * Persists the cv-service's YOLO tracking/zone/heatmap/queue analytics
 * (see cv-service/app/services/video_analyzer.py) into RETAILQ's own
 * tables: VisitorAnalytics, HeatmapAnalytics, QueueAnalytics and
 * TrackingAnalytics, all keyed to this video. This is the "CCTV Video
 * -> Computer Vision -> Visitor Analytics -> Heatmap -> Traffic/Dwell
 * Time -> Dashboard" integration link.
 *
 * Idempotent: re-running sync for the same video replaces its prior
 * analytics rows rather than duplicating them (a transaction deletes
 * then re-inserts), so polling this endpoint again after a re-process
 * never produces duplicate data.
 */
async function syncAnalytics(id) {
  const existing = await repository.findById(id);
  if (!existing) throw ApiError.notFound('Video not found');
  if (!existing.cvJobId) {
    throw ApiError.badRequest('This video was registered manually and has no cv-service analytics to sync');
  }

  const job = await cvClient.getJobResult(existing.cvJobId);
  if (job.status !== 'PROCESSED') {
    throw ApiError.badRequest(`Video processing is not finished yet (status: ${job.status}) - nothing to sync`);
  }

  const analytics = job.analytics;
  if (!analytics || !analytics.available) {
    throw ApiError.badRequest(
      analytics?.error
        ? `CV analytics are unavailable for this video: ${analytics.error}`
        : 'This video has no analytics to sync (processing may have completed before analysis ran)'
    );
  }

  const baseDate = existing.recordedAt || existing.createdAt;
  const secondsToDate = (seconds) => new Date(baseDate.getTime() + Math.round((seconds || 0) * 1000));

  const summary = await prisma.$transaction(async (tx) => {
    await Promise.all([
      tx.visitorAnalytics.deleteMany({ where: { videoId: id } }),
      tx.heatmapAnalytics.deleteMany({ where: { videoId: id } }),
      tx.queueAnalytics.deleteMany({ where: { videoId: id } }),
      tx.trackingAnalytics.deleteMany({ where: { videoId: id } }),
    ]);

    await tx.visitorAnalytics.create({
      data: {
        videoId: id,
        date: baseDate,
        totalVisitors: analytics.totalVisitors || 0,
        newVisitors: analytics.newVisitors != null ? analytics.newVisitors : analytics.totalVisitors || 0,
        returningVisitors: analytics.returningVisitors != null ? analytics.returningVisitors : 0,
        avgDwellTimeSeconds: Math.round(analytics.avgDwellTimeSeconds || 0),
      },
    });

    if (analytics.zones?.length) {
      await tx.heatmapAnalytics.createMany({
        data: analytics.zones.map((zone) => ({
          videoId: id,
          zoneName: zone.zoneName,
          intensityScore: zone.intensityScore,
          avgDwellSeconds: zone.avgDwellSeconds != null ? Number(zone.avgDwellSeconds) : null,
          date: baseDate,
        })),
      });
    }

    if (analytics.queue) {
      await tx.queueAnalytics.create({
        data: {
          videoId: id,
          queueName: analytics.queue.zoneName,
          avgWaitTimeSeconds: Math.round(analytics.queue.avgWaitTimeSeconds || 0),
          maxQueueLength: analytics.queue.maxQueueLength || 0,
          date: baseDate,
        },
      });
    }

    if (analytics.tracks?.length) {
      const validTypes = new Set(['PERSON', 'CART', 'STAFF', 'UNKNOWN']);
      await tx.trackingAnalytics.createMany({
        data: analytics.tracks.map((track) => ({
          videoId: id,
          objectType: validTypes.has(track.objectType) ? track.objectType : 'PERSON',
          trackId: String(track.trackId),
          path: track.path,
          dwellSeconds: track.dwellSeconds != null ? Number(track.dwellSeconds) : null,
          zonesVisited: Array.isArray(track.zonesVisited)
            ? track.zonesVisited.join(', ')
            : track.zonesVisited || null,
          enteredAt: secondsToDate(track.enteredAtSeconds),
          exitedAt: secondsToDate(track.exitedAtSeconds),
        })),
      });
    }

    await tx.video.update({
      where: { id },
      data: {
        progress: 100,
        trafficLevel: analytics.trafficLevel || null,
        peakTrafficWindow: analytics.peakTrafficWindow || null,
        mostActiveZone: analytics.mostActiveZone || null,
        heatmapGrid: analytics.heatmapGrid || undefined,
        inCount: analytics.inCount != null ? Number(analytics.inCount) : null,
        outCount: analytics.outCount != null ? Number(analytics.outCount) : null,
        lineConfig: analytics.lineConfig || undefined,
      },
    });

    return {
      totalVisitors: analytics.totalVisitors || 0,
      zonesRecorded: analytics.zones?.length || 0,
      tracksRecorded: analytics.tracks?.length || 0,
      queueRecorded: !!analytics.queue,
    };
  });

  const QUEUE_ALERT_THRESHOLD = 4;
  if ((analytics.queue?.maxQueueLength || 0) >= QUEUE_ALERT_THRESHOLD) {
    const label = existing.title || existing.originalFileName || 'Store Camera';
    await notificationService
      .notifyRoles([ROLES.ADMIN, ROLES.MANAGER], {
        title: `Queue congestion alert: ${label}`,
        message: `Peak queue length reached ${analytics.queue.maxQueueLength} people (avg wait ${Math.round(
          analytics.queue.avgWaitTimeSeconds || 0
        )}s) in ${analytics.queue.zoneName || 'Checkout'}.`,
        type: 'WARNING',
      })
      .catch(() => {});
  }

  logger.info(`[videos.service] synced CV analytics for video ${id}: ${JSON.stringify(summary)}`);
  return summary;
}

async function getPreviewFrame(id) {
  const existing = await repository.findById(id);
  if (!existing) throw ApiError.notFound('Video not found');
  if (!existing.cvJobId) {
    return null;
  }
  try {
    return await cvClient.getPreviewFrame(existing.cvJobId);
  } catch (err) {
    if (err.statusCode === 404 || err.statusCode === 400 || err.statusCode === 502) {
      return null;
    }
    throw err;
  }
}

let videoSyncTimer = null;
let videoSyncRunning = false;

/**
 * Server-side poller so any PROCESSING video finishes syncing analytics even
 * after the user navigates away from the /videos page.
 */
async function recoverAndSyncProcessingVideos() {
  if (videoSyncRunning) return 0;
  videoSyncRunning = true;
  let synced = 0;
  try {
    if (!prisma.video?.findMany) return 0;
    const pending = await prisma.video.findMany({
      where: { status: 'PROCESSING', cvJobId: { not: null } },
      take: 20,
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    for (const v of pending) {
      try {
        // eslint-disable-next-line no-await-in-loop
        await refreshStatus(v.id);
        synced += 1;
      } catch (err) {
        logger.warn(`[videos.service] background sync skipped for video ${v.id}: ${err.message}`);
      }
    }
  } finally {
    videoSyncRunning = false;
  }
  return synced;
}

function startVideoSyncSweeper({ intervalMs = 15000 } = {}) {
  if (videoSyncTimer) return;
  const tick = () =>
    recoverAndSyncProcessingVideos().catch((err) => {
      logger.error(`[videos.service] video sync sweep error: ${err.message}`);
    });
  videoSyncTimer = setInterval(tick, intervalMs);
  videoSyncTimer.unref();
}

function stopVideoSyncSweeper() {
  if (videoSyncTimer) clearInterval(videoSyncTimer);
  videoSyncTimer = null;
}

// ---------------------------------------------------------------------
// Saved Camera Configs + Live RTSP / HTTP / Webcam Streaming
// ---------------------------------------------------------------------

function normalizeLiveUrl(sourceType, rawUrl) {
  const kind = String(sourceType || 'RTSP').toUpperCase();
  const url = String(rawUrl || '').trim();
  if (kind === 'WEBCAM') {
    const idx = url.replace(/^webcam:/i, '').trim() || '0';
    if (!/^\d+$/.test(idx)) {
      throw ApiError.badRequest('Webcam device index must be a non-negative integer (e.g. 0)');
    }
    return idx;
  }
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw ApiError.badRequest('Enter a valid RTSP or HTTP camera stream URL (e.g. rtsp://192.168.1.50:554/stream1)');
  }
  if (!['rtsp:', 'rtsps:', 'http:', 'https:'].includes(parsed.protocol)) {
    throw ApiError.badRequest('Stream URL must start with rtsp://, rtsps://, http://, or https://');
  }
  return url;
}

async function listCameras() {
  const rows = await prisma.cameraSource.findMany({
    orderBy: { createdAt: 'desc' },
  });
  return rows.map(sanitizeCamera);
}

async function createCamera(data, actorId = null) {
  const sourceType = (data.sourceType || 'RTSP').toUpperCase();
  const normalizedUrl = normalizeLiveUrl(sourceType, data.streamUrl);
  const created = await prisma.cameraSource.create({
    data: {
      name: data.name.trim(),
      sourceType,
      streamUrl: redactStreamUrl(normalizedUrl),
      cameraLocation: data.cameraLocation?.trim() || null,
      username: data.username?.trim() || null,
      passwordEncrypted: encryptSecret(data.password),
      frameSkip: data.frameSkip ?? 5,
      storeRawVideo: Boolean(data.storeRawVideo),
      zonesConfig: data.zonesConfig || undefined,
      lineConfig: data.lineConfig || undefined,
      isActive: data.isActive !== undefined ? Boolean(data.isActive) : true,
      createdById: actorId,
    },
  });
  return sanitizeCamera(created);
}

async function updateCamera(cameraId, data) {
  const existing = await prisma.cameraSource.findUnique({ where: { id: cameraId } });
  if (!existing) throw ApiError.notFound('Camera configuration not found');

  const nextSourceType = (data.sourceType || existing.sourceType).toUpperCase();
  const nextUrl =
    data.streamUrl !== undefined ? redactStreamUrl(normalizeLiveUrl(nextSourceType, data.streamUrl)) : existing.streamUrl;

  let nextPasswordEncrypted = existing.passwordEncrypted;
  if (data.clearPassword) {
    nextPasswordEncrypted = null;
  } else if (data.password !== undefined && data.password !== '') {
    nextPasswordEncrypted = encryptSecret(data.password);
  }

  const updated = await prisma.cameraSource.update({
    where: { id: cameraId },
    data: {
      ...(data.name !== undefined ? { name: data.name.trim() } : {}),
      sourceType: nextSourceType,
      streamUrl: nextUrl,
      ...(data.cameraLocation !== undefined ? { cameraLocation: data.cameraLocation?.trim() || null } : {}),
      ...(data.username !== undefined ? { username: data.username?.trim() || null } : {}),
      passwordEncrypted: nextPasswordEncrypted,
      ...(data.frameSkip !== undefined ? { frameSkip: data.frameSkip } : {}),
      ...(data.storeRawVideo !== undefined ? { storeRawVideo: Boolean(data.storeRawVideo) } : {}),
      ...(data.zonesConfig !== undefined ? { zonesConfig: data.zonesConfig } : {}),
      ...(data.lineConfig !== undefined ? { lineConfig: data.lineConfig } : {}),
      ...(data.isActive !== undefined ? { isActive: Boolean(data.isActive) } : {}),
    },
  });
  return sanitizeCamera(updated);
}

async function deleteCamera(cameraId) {
  const existing = await prisma.cameraSource.findUnique({ where: { id: cameraId } });
  if (!existing) throw ApiError.notFound('Camera configuration not found');
  await prisma.cameraSource.delete({ where: { id: cameraId } });
  return true;
}

async function resolveStreamCredentials(payload = {}) {
  let camera = null;
  if (payload.cameraId) {
    camera = await prisma.cameraSource.findUnique({ where: { id: payload.cameraId } });
    if (!camera) throw ApiError.notFound('Camera configuration not found');
  }

  const sourceType = (payload.sourceType || camera?.sourceType || 'RTSP').toUpperCase();
  const rawUrl = payload.streamUrl || camera?.streamUrl;
  if (!rawUrl && sourceType !== 'WEBCAM') {
    throw ApiError.badRequest('Stream URL or saved camera is required');
  }
  const streamUrl = normalizeLiveUrl(sourceType, rawUrl || '0');
  const username = payload.username !== undefined ? payload.username : camera?.username || null;
  const password =
    payload.password !== undefined && payload.password !== ''
      ? payload.password
      : camera?.passwordEncrypted
      ? decryptSecret(camera.passwordEncrypted)
      : null;

  return { camera, sourceType, streamUrl, username, password };
}

async function testCameraConnection(payload = {}) {
  const { camera, sourceType, streamUrl, username, password } = await resolveStreamCredentials(payload);
  let result;
  try {
    result = await cvClient.testStream({ sourceType, streamUrl, username, password });
  } catch (err) {
    result = {
      ok: false,
      reachable: false,
      sourceType,
      redactedUrl: redactStreamUrl(streamUrl),
      message: err.message || 'CV service unreachable while testing camera connection',
      metadata: null,
    };
  }

  if (camera) {
    await prisma.cameraSource
      .update({
        where: { id: camera.id },
        data: {
          lastTestedAt: new Date(),
          lastTestStatus: result.ok ? 'SUCCESS' : 'FAILED',
          lastTestMessage: String(result.message || '').slice(0, 500),
        },
      })
      .catch(() => {});
  }

  return result;
}

async function startLiveStream(payload = {}) {
  const { camera, sourceType, streamUrl, username, password } = await resolveStreamCredentials(payload);
  const frameSkip = payload.frameSkip ?? camera?.frameSkip ?? 5;
  const storeRawVideo = payload.storeRawVideo !== undefined ? Boolean(payload.storeRawVideo) : Boolean(camera?.storeRawVideo);
  const zones = payload.zones || camera?.zonesConfig || undefined;
  const lineConfig = payload.lineConfig || camera?.lineConfig || undefined;

  const stream = await cvClient.startStream({
    source: streamUrl,
    sourceType,
    username,
    password,
    frameSkip,
    maxFrames: payload.maxFrames || 120,
    zones,
    lineConfig,
    storeRawVideo,
  });

  const existingVideo = stream?.jobId
    ? await prisma.video.findFirst({ where: { cvJobId: stream.jobId } })
    : null;

  let video = existingVideo;
  if (!video && stream?.jobId) {
    const label =
      payload.title?.trim() ||
      camera?.name ||
      (sourceType === 'WEBCAM' ? `Webcam #${streamUrl}` : `Live CCTV (${redactStreamUrl(streamUrl)})`);
    video = await repository.create({
      title: label,
      sourceUrl: redactStreamUrl(streamUrl),
      sourceType,
      cameraId: camera?.id || null,
      cameraLocation: payload.cameraLocation || camera?.cameraLocation || null,
      recordedAt: new Date(),
      status: 'PROCESSING',
      cvJobId: stream.jobId,
      processingStage: 'analyzing_live_stream',
      progress: 10,
      zonesConfig: zones || undefined,
      lineConfig: lineConfig || undefined,
    });
  }

  return { stream, video };
}

async function stopLiveStream() {
  const stream = await cvClient.stopStream();
  let video = null;
  if (stream?.jobId) {
    const found = await prisma.video.findFirst({ where: { cvJobId: stream.jobId } });
    if (found) {
      video = await refreshStatus(found.id).catch(() => found);
    }
  }
  return { stream, video };
}

async function getLiveStreamStatus() {
  let stream;
  try {
    stream = await cvClient.getStreamStatus();
  } catch (err) {
    return {
      enabled: false,
      running: false,
      lastError: err.message || 'CV service unavailable',
      unavailable: true,
    };
  }
  if (!stream?.running && stream?.jobId) {
    const found = await prisma.video.findFirst({ where: { cvJobId: stream.jobId, status: 'PROCESSING' } });
    if (found) {
      await refreshStatus(found.id).catch(() => {});
    }
  }
  return stream;
}

async function analyzeWebcamCapture(payload = {}) {
  const job = await cvClient.analyzeFramesBatch({
    frames: payload.frames,
    intervalSeconds: payload.intervalSeconds || 1.0,
    zones: payload.zones || undefined,
    lineConfig: payload.lineConfig || undefined,
  });

  const record = await repository.create({
    title: payload.title?.trim() || `Webcam Capture (${new Date().toLocaleTimeString()})`,
    sourceUrl: `cv-service://${job.jobId}`,
    sourceType: 'WEBCAM',
    cameraLocation: payload.cameraLocation || 'Browser Webcam',
    recordedAt: new Date(),
    status: job.status || 'PROCESSED',
    cvJobId: job.jobId,
    originalFileName: job.originalFileName,
    fileSizeMb: 0,
    processingStage: job.stage || 'completed',
    progress: 100,
    framesExtracted: job.frames?.framesExtracted ?? payload.frames.length,
    zonesConfig: payload.zones || undefined,
    lineConfig: payload.lineConfig || undefined,
    ...metadataToVideoFields(job),
  });

  await syncAnalytics(record.id).catch((err) => {
    logger.warn(`[videos.service] syncAnalytics failed for webcam capture ${record.id}: ${err.message}`);
  });

  return repository.findById(record.id);
}

module.exports = Object.assign(videoService, {
  upload,
  refreshStatus,
  getProcessingResult,
  syncAnalytics,
  getPreviewFrame,
  notifyVideoTerminalState,
  recoverAndSyncProcessingVideos,
  startVideoSyncSweeper,
  stopVideoSyncSweeper,
  listCameras,
  createCamera,
  updateCamera,
  deleteCamera,
  testCameraConnection,
  startLiveStream,
  stopLiveStream,
  getLiveStreamStatus,
  analyzeWebcamCapture,
});
