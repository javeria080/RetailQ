/**
 * RETAILQ - CV Service Client
 * Thin axios wrapper for calling the Python FastAPI `cv-service`'s
 * video upload/processing pipeline. Authenticates with the shared
 * internal API key (X-Internal-Api-Key), matching
 * cv-service/app/core/security.py.
 */
const fs = require('fs');
const axios = require('axios');
const FormData = require('form-data');
const env = require('../../config/env');
const logger = require('../../config/logger');
const ApiError = require('../../common/ApiError');

const cvServiceHttp = axios.create({
  baseURL: `${env.CV_SERVICE_BASE_URL}/api/v1`,
  timeout: 300000, // large video uploads / frame extraction can legitimately take a few minutes
  headers: { 'X-Internal-Api-Key': env.CV_SERVICE_API_KEY },
});

function normalizeError(error) {
  if (error.code === 'ECONNREFUSED' || error.code === 'ECONNABORTED') {
    return ApiError.internal('CV service is unreachable. Confirm it is running and CV_SERVICE_BASE_URL is correct.');
  }
  if (error.response) {
    const { status: statusCode, data } = error.response;
    return new ApiError(statusCode || 502, data?.message || 'CV service returned an error', data?.errors || []);
  }
  logger.error(`[cv.client] CV service call failed: ${error.message}`);
  return ApiError.internal('CV service request failed');
}

/**
 * Streams a locally-stored video file (from videoUpload.middleware.js's
 * disk storage) to the cv-service's /video/upload endpoint. Never
 * buffers the whole file in Node memory - `form-data` reads it as a
 * stream.
 * @param {string} filePath - path to the temp file multer saved
 * @param {string} originalName - original filename to forward
 * @param {string} [mimeType]
 */
async function uploadVideo(filePath, originalName, mimeType, zones = null, lineConfig = null) {
  const form = new FormData();
  form.append('file', fs.createReadStream(filePath), { filename: originalName, contentType: mimeType });
  if (zones) {
    form.append('zones', typeof zones === 'string' ? zones : JSON.stringify(zones));
  }
  if (lineConfig) {
    form.append('lineConfig', typeof lineConfig === 'string' ? lineConfig : JSON.stringify(lineConfig));
  }

  try {
    const { data } = await cvServiceHttp.post('/video/upload', form, {
      headers: { ...form.getHeaders(), 'X-Internal-Api-Key': env.CV_SERVICE_API_KEY },
      maxBodyLength: Infinity,
      maxContentLength: Infinity,
    });
    return data?.data ?? data;
  } catch (error) {
    throw normalizeError(error);
  }
}

async function getJobStatus(jobId) {
  try {
    const { data } = await cvServiceHttp.get(`/video/status/${jobId}`);
    return data?.data ?? data;
  } catch (error) {
    throw normalizeError(error);
  }
}

async function getJobResult(jobId) {
  try {
    const { data } = await cvServiceHttp.get(`/video/result/${jobId}`);
    return data?.data ?? data;
  } catch (error) {
    throw normalizeError(error);
  }
}

async function deleteJob(jobId) {
  try {
    await cvServiceHttp.delete(`/video/${jobId}`);
  } catch (error) {
    // Best-effort cleanup - don't fail the caller's own delete flow
    // just because the cv-service copy is already gone/unreachable.
    logger.warn(`[cv.client] failed to delete cv-service job ${jobId}: ${error.message}`);
  }
}

async function getPreviewFrame(jobId) {
  try {
    const response = await cvServiceHttp.get(`/video/${jobId}/preview-frame`, {
      responseType: 'arraybuffer',
    });
    return Buffer.from(response.data);
  } catch (error) {
    throw normalizeError(error);
  }
}

async function testStream(payload) {
  try {
    const { data } = await cvServiceHttp.post('/video/stream/test', payload, { timeout: 20000 });
    return data?.data ?? data;
  } catch (error) {
    throw normalizeError(error);
  }
}

async function startStream(payload) {
  try {
    const { data } = await cvServiceHttp.post('/video/stream/start', payload, { timeout: 30000 });
    return data?.data ?? data;
  } catch (error) {
    throw normalizeError(error);
  }
}

async function stopStream() {
  try {
    const { data } = await cvServiceHttp.post('/video/stream/stop', {}, { timeout: 20000 });
    return data?.data ?? data;
  } catch (error) {
    throw normalizeError(error);
  }
}

async function getStreamStatus() {
  try {
    const { data } = await cvServiceHttp.get('/video/stream/status', { timeout: 10000 });
    return data?.data ?? data;
  } catch (error) {
    throw normalizeError(error);
  }
}

async function analyzeFramesBatch(payload) {
  try {
    const { data } = await cvServiceHttp.post('/video/stream/analyze-frames', payload, {
      timeout: 120000,
      maxBodyLength: Infinity,
    });
    return data?.data ?? data;
  } catch (error) {
    throw normalizeError(error);
  }
}

module.exports = {
  uploadVideo,
  getJobStatus,
  getJobResult,
  deleteJob,
  getPreviewFrame,
  testStream,
  startStream,
  stopStream,
  getStreamStatus,
  analyzeFramesBatch,
};
