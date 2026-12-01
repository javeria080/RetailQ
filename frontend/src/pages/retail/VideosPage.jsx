/**
 * RETAILQ - Videos Page (CCTV source footage)
 * Primary flow: "Upload Video" streams a file to the cv-service (see
 * VideoUploadDialog + backend/src/modules/videos) and the row shows
 * up immediately with status PROCESSING; the table polls every few
 * seconds so PROCESSING rows flip to PROCESSED/FAILED without a
 * manual refresh. Manual metadata editing (title/camera/etc.) is
 * still available via the row-level edit action for videos that need
 * correcting after the fact, but there's no generic "Add" button
 * anymore - upload is how videos get in.
 */
import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Chip, CircularProgress, LinearProgress, Tooltip } from '@mui/material';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import LinkedCameraOutlinedIcon from '@mui/icons-material/LinkedCameraOutlined';
import StopCircleOutlinedIcon from '@mui/icons-material/StopCircleOutlined';
import InsightsOutlinedIcon from '@mui/icons-material/InsightsOutlined';
import IconButton from '@mui/material/IconButton';
import toast from 'react-hot-toast';
import ResourcePage from '../../components/common/ResourcePage.jsx';
import Modal from '../../components/common/Modal.jsx';
import VideoUploadDialog from '../../components/dashboard/VideoUploadDialog.jsx';
import { videosApi } from '../../api/retail.api';
import { VIDEO_STATUS_OPTIONS, StatusChipColor, formatDate, formatDateTime, formatDuration } from '../../utils/retailConstants';

const PROCESSING_STAGE_LABELS = {
  queued: 'Queued',
  validating: 'Validating',
  extracting_metadata: 'Reading metadata',
  extracting_frames: 'Extracting frames',
  analyzing_frames: 'Analyzing frames (YOLO + ByteTrack)',
  connecting_stream: 'Connecting to live stream',
  analyzing_live_stream: 'Streaming & analyzing live frames',
  completed: 'Completed',
  failed: 'Failed',
};

function buildConfig(openUploadDialog, openLiveDialog, openResultsModal) {
  return {
    title: 'Videos',
    description: 'CCTV footage and live camera sources analyzed for footfall, dwell time, zones & heatmaps.',
    resource: 'videos',
    entityLabel: 'Video',
    api: videosApi,
    defaultSortBy: 'createdAt',
    hideCreateButton: true,
    pollIntervalMs: 5000, // reflect PROCESSING -> PROCESSED/FAILED without a manual refresh
    headerExtra: () => (
      <>
        <Button
          variant="outlined"
          className="whitespace-nowrap shrink-0"
          startIcon={<LinkedCameraOutlinedIcon />}
          onClick={openLiveDialog}
        >
          Live Camera
        </Button>
        <Button
          variant="contained"
          className="whitespace-nowrap shrink-0"
          startIcon={<UploadFileIcon />}
          onClick={openUploadDialog}
        >
          Upload Video
        </Button>
      </>
    ),
    emptyValues: { title: '', sourceUrl: '', cameraLocation: '', durationSeconds: '', status: 'PENDING', recordedAt: '' },
    columns: [
      {
        key: 'title',
        label: 'Title',
        sortable: true,
        render: (row) => <span className="font-medium block max-w-[155px] truncate" title={row.title}>{row.title}</span>,
      },
      {
        key: 'sourceType',
        label: 'Source',
        render: (row) => (
          <Chip
            size="small"
            variant="outlined"
            color={row.sourceType === 'RTSP' || row.sourceType === 'HTTP' ? 'secondary' : row.sourceType === 'WEBCAM' ? 'info' : 'default'}
            label={row.sourceType || (row.cvJobId ? 'UPLOAD' : 'MANUAL')}
          />
        ),
        exportValue: (row) => row.sourceType || (row.cvJobId ? 'UPLOAD' : 'MANUAL'),
      },
      {
        key: 'cameraLocation',
        label: 'Location',
        render: (row) => (
          <span className="block max-w-[115px] truncate" title={row.cameraLocation || 'Main Store'}>
            {row.cameraLocation || 'Main Store'}
          </span>
        ),
        exportValue: (row) => row.cameraLocation || 'Main Store',
      },
      {
        key: 'status',
        label: 'Status',
        render: (row) => {
          const stageLabel = row.processingStage ? PROCESSING_STAGE_LABELS[row.processingStage] || row.processingStage : '';
          const showStage = stageLabel && stageLabel.toLowerCase() !== row.status.toLowerCase();
          return (
            <div className="flex flex-col gap-0.5">
              <Chip size="small" label={row.status} color={StatusChipColor(row.status)} />
              {row.status === 'PROCESSING' && (
                <div className="mt-0.5 space-y-0.5">
                  {(showStage || row.progress != null) && (
                    <span className="text-xs text-gray-500 dark:text-slate-400">
                      {showStage ? stageLabel : ''}
                      {row.progress != null ? `${showStage ? ' ' : ''}(${row.progress}%)` : ''}
                    </span>
                  )}
                  {typeof row.progress === 'number' && (
                    <LinearProgress variant="determinate" value={Math.min(100, row.progress)} sx={{ height: 4, borderRadius: 4 }} />
                  )}
                </div>
              )}
              {row.status === 'FAILED' && row.processingError && (
                <Tooltip title={row.processingError}>
                  <span className="text-xs text-red-500 truncate max-w-[160px]">{row.processingError}</span>
                </Tooltip>
              )}
            </div>
          );
        },
      },
      {
        key: 'durationSeconds',
        label: 'Media Info',
        render: (row) => (
          <div className="whitespace-nowrap text-xs">
            <span className="font-medium text-gray-800 dark:text-slate-100">{formatDuration(row.durationSeconds)}</span>
            {(row.framesExtracted != null || row.fileSizeMb != null) && (
              <span className="text-gray-500 dark:text-slate-400">
                {' · '}
                {[row.framesExtracted != null ? `${row.framesExtracted}f` : null, row.fileSizeMb != null ? `${row.fileSizeMb.toFixed(1)} MB` : null]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            )}
          </div>
        ),
        exportValue: (row) => formatDuration(row.durationSeconds),
      },
      { key: 'recordedAt', label: 'Recorded', sortable: true, render: (row) => <span className="whitespace-nowrap">{formatDate(row.recordedAt)}</span> },
    ],
    exportColumns: [
      { key: 'title', label: 'Title' },
      { key: 'sourceType', label: 'Source', exportValue: (row) => row.sourceType || (row.cvJobId ? 'UPLOAD' : 'MANUAL') },
      { key: 'cameraLocation', label: 'Camera Location', exportValue: (row) => row.cameraLocation || 'Main Store' },
      { key: 'status', label: 'Status' },
      { key: 'durationSeconds', label: 'Duration', exportValue: (row) => formatDuration(row.durationSeconds) },
      { key: 'framesExtracted', label: 'Frames', exportValue: (row) => row.framesExtracted ?? '' },
      { key: 'fileSizeMb', label: 'Size (MB)', exportValue: (row) => (row.fileSizeMb != null ? row.fileSizeMb.toFixed(1) : '') },
      { key: 'recordedAt', label: 'Recorded', exportValue: (row) => formatDate(row.recordedAt) },
      { key: 'createdAt', label: 'Uploaded', exportValue: (row) => formatDateTime(row.createdAt) },
    ],
    formFields: [
      { name: 'title', label: 'Title', type: 'text', required: true, fullWidth: true },
      { name: 'cameraLocation', label: 'Camera Location', type: 'text' },
      { name: 'status', label: 'Status', type: 'select', options: VIDEO_STATUS_OPTIONS },
      { name: 'recordedAt', label: 'Recorded At', type: 'date' },
    ],
    beforeSubmit: (values) => ({
      ...values,
      recordedAt: values.recordedAt || null,
    }),
    extraActions: (row) =>
      row.status === 'PROCESSED' && row.cvJobId ? (
        <Tooltip title="View CV Analytics">
          <IconButton size="small" color="primary" onClick={() => openResultsModal(row)} aria-label="View CV Analytics">
            <InsightsOutlinedIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      ) : null,
  };
}

function VideosPage() {
  const [uploadOpen, setUploadOpen] = useState(false);
  const [dialogMode, setDialogMode] = useState('upload');
  const [refreshKey, setRefreshKey] = useState(0);
  const [resultModalOpen, setResultModalOpen] = useState(false);
  const [resultLoading, setResultLoading] = useState(false);
  const [selectedResult, setSelectedResult] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [liveStatus, setLiveStatus] = useState(null);
  const [stoppingStream, setStoppingStream] = useState(false);

  const pollLiveStatus = useCallback(async () => {
    try {
      const { data } = await videosApi.streamStatus();
      setLiveStatus(data.data || null);
    } catch {
      setLiveStatus(null);
    }
  }, []);

  useEffect(() => {
    pollLiveStatus();
  }, [pollLiveStatus, refreshKey]);

  useEffect(() => {
    if (!liveStatus?.running) return undefined;
    const id = setInterval(pollLiveStatus, 3000);
    return () => clearInterval(id);
  }, [liveStatus?.running, pollLiveStatus]);

  const handleStopStream = async () => {
    setStoppingStream(true);
    try {
      await videosApi.stopStream();
      toast.success('Live stream stopped and analytics synced');
      await pollLiveStatus();
      setRefreshKey((k) => k + 1);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to stop live stream');
    } finally {
      setStoppingStream(false);
    }
  };

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const closeResultsModal = () => {
    setResultModalOpen(false);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
  };

  const openResultsModal = async (row) => {
    setResultModalOpen(true);
    setResultLoading(true);
    setSelectedResult(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
    try {
      const [{ data }, frameUrl] = await Promise.all([
        videosApi.getResult(row.id),
        videosApi.getPreviewFrame(row.id).catch(() => null),
      ]);
      setSelectedResult(data.data);
      setPreviewUrl(frameUrl);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load video analytics');
      setResultModalOpen(false);
    } finally {
      setResultLoading(false);
    }
  };

  const openDialog = (mode) => {
    setDialogMode(mode);
    setUploadOpen(true);
  };
  const config = buildConfig(() => openDialog('upload'), () => openDialog('live'), openResultsModal);
  const analytics = selectedResult?.job?.analytics;
  const heatmapGrid = analytics?.heatmapGrid || selectedResult?.video?.heatmapGrid;
  const gridMax = Array.isArray(heatmapGrid)
    ? Math.max(1, ...heatmapGrid.flat().map((v) => Number(v || 0)))
    : 1;

  return (
    <>
      {liveStatus?.running && (
        <Alert
          severity="info"
          className="mb-4 rounded-xl"
          action={
            <Button
              color="error"
              size="small"
              variant="contained"
              startIcon={stoppingStream ? <CircularProgress size={14} color="inherit" /> : <StopCircleOutlinedIcon />}
              onClick={handleStopStream}
              disabled={stoppingStream}
            >
              {stoppingStream ? 'Stopping…' : 'Stop Stream'}
            </Button>
          }
        >
          <div className="text-sm font-semibold">
            Live {liveStatus.sourceType} Stream Active ({liveStatus.source})
          </div>
          <div className="text-xs mt-0.5">
            Current people: <strong>{liveStatus.latestPersonCount ?? 0}</strong> · Unique tracks:{' '}
            <strong>{liveStatus.totalVisitors ?? 0}</strong> · In/Out:{' '}
            <strong>
              {liveStatus.inCount ?? 0}/{liveStatus.outCount ?? 0}
            </strong>{' '}
            · Processed: <strong>{liveStatus.framesProcessed ?? 0}</strong> frames (skip {liveStatus.frameSkip || 1}) ·
            Reconnects: <strong>{liveStatus.reconnectCount ?? 0}</strong>
          </div>
        </Alert>
      )}
      {!liveStatus?.running && liveStatus?.lastError && (
        <Alert severity="warning" className="mb-4 rounded-xl">
          Last live stream notice: {liveStatus.lastError}
        </Alert>
      )}
      <ResourcePage config={config} refreshTrigger={refreshKey} />
      <VideoUploadDialog
        open={uploadOpen}
        initialMode={dialogMode}
        onClose={() => setUploadOpen(false)}
        onUploaded={() => setRefreshKey((k) => k + 1)}
      />
      <Modal
        open={resultModalOpen}
        onClose={closeResultsModal}
        title={selectedResult?.video?.title ? `CV Analytics — ${selectedResult.video.title}` : 'CV Analytics'}
        maxWidth="md"
      >
        {resultLoading ? (
          <div className="flex justify-center py-8">
            <CircularProgress size={28} />
          </div>
        ) : !analytics || !analytics.available ? (
          <p className="text-sm text-gray-500 dark:text-slate-400">
            {analytics?.error || 'Analytics are not available for this video.'}
          </p>
        ) : (
          <div className="space-y-4">
            {previewUrl && (
              <div className="rounded-xl overflow-hidden border border-gray-200 dark:border-slate-700 bg-slate-950">
                <img
                  src={previewUrl}
                  alt="Annotated ByteTrack and zone preview"
                  className="w-full max-h-64 object-contain mx-auto"
                />
                <p className="text-[11px] text-slate-300 px-3 py-1.5 bg-slate-900">
                  Annotated Keyframe Preview — YOLO person detections, ByteTrack IDs, and store zones
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-lg bg-gray-50 dark:bg-slate-800">
                <p className="text-xs text-gray-500 dark:text-slate-400">Estimated Visitors</p>
                <p className="text-xl font-bold">{analytics.estimatedUniqueVisitors ?? analytics.totalVisitors ?? 0}</p>
                {(analytics.returningVisitors > 0 || analytics.newVisitors > 0) && (
                  <p className="text-[11px] text-gray-500 dark:text-slate-400">
                    New {analytics.newVisitors ?? 0} · Returning ~{analytics.returningVisitors ?? 0} (est.)
                  </p>
                )}
              </div>
              <div className="p-3 rounded-lg bg-gray-50 dark:bg-slate-800">
                <p className="text-xs text-gray-500 dark:text-slate-400">Avg Dwell Time</p>
                <p className="text-xl font-bold">{analytics.avgDwellTimeSeconds ?? 0}s</p>
              </div>
              <div className="p-3 rounded-lg bg-gray-50 dark:bg-slate-800">
                <p className="text-xs text-gray-500 dark:text-slate-400">Traffic / Entry-Exit</p>
                <p className="text-xl font-bold">{analytics.trafficLevel || '—'}</p>
                {(analytics.inCount != null || selectedResult?.video?.inCount != null) && (
                  <p className="text-[11px] text-gray-500 dark:text-slate-400">
                    In: {analytics.inCount ?? selectedResult?.video?.inCount ?? 0} · Out: {analytics.outCount ?? selectedResult?.video?.outCount ?? 0}
                  </p>
                )}
              </div>
              <div className="p-3 rounded-lg bg-gray-50 dark:bg-slate-800">
                <p className="text-xs text-gray-500 dark:text-slate-400">Most Active Zone</p>
                <p className="text-xl font-bold">{analytics.mostActiveZone || '—'}</p>
              </div>
            </div>

            {analytics.peakTrafficWindow && (
              <p className="text-xs text-gray-500 dark:text-slate-400">
                Peak traffic window: <strong>{analytics.peakTrafficWindow}</strong>
                {analytics.processedFrames != null && (
                  <> · Frames analyzed: <strong>{analytics.processedFrames}</strong></>
                )}
              </p>
            )}

            {Array.isArray(heatmapGrid) && heatmapGrid.length > 0 && (
              <div>
                <p className="text-sm font-semibold mb-2">2D Spatial Foot-Traffic Heatmap (12×8 Grid)</p>
                <div className="grid gap-1 p-2 rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900">
                  {heatmapGrid.map((rowVals, rIdx) => (
                    <div key={rIdx} className="grid grid-cols-12 gap-1">
                      {rowVals.map((val, cIdx) => {
                        const intensity = Number(val || 0) / gridMax;
                        return (
                          <Tooltip key={cIdx} title={`Cell (${cIdx + 1}, ${rIdx + 1}): ${val} detection(s)`}>
                            <div
                              className="h-4 rounded-sm transition-colors"
                              style={{
                                backgroundColor:
                                  intensity === 0
                                    ? 'rgba(148, 163, 184, 0.16)'
                                    : `rgba(124, 58, 237, ${Math.min(0.95, 0.18 + intensity * 0.8)})`,
                              }}
                            />
                          </Tooltip>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {analytics.zones?.length > 0 && (
              <div>
                <p className="text-sm font-semibold mb-2">Zone Heatmap Intensity</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {analytics.zones.map((z) => (
                    <div key={z.zoneName} className="p-2.5 rounded-lg border border-gray-200 dark:border-slate-700">
                      <div className="flex justify-between text-sm font-medium">
                        <span>{z.zoneName}</span>
                        <span>{z.intensityScore}%</span>
                      </div>
                      <p className="text-xs text-gray-500 dark:text-slate-400">
                        {z.visitCount != null ? `${z.visitCount} detections` : z.avgDwellSeconds != null ? `Avg dwell: ${Number(z.avgDwellSeconds).toFixed(1)}s` : 'Zone recorded'}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {analytics.queue && (
              <div className="p-3 rounded-lg border border-gray-200 dark:border-slate-700 text-sm flex items-center justify-between gap-2">
                <div>
                  <span className="font-semibold">{analytics.queue.zoneName} Queue:</span>{' '}
                  Max length {analytics.queue.maxQueueLength}, avg wait {analytics.queue.avgWaitTimeSeconds}s
                </div>
                {Number(analytics.queue.maxQueueLength || 0) >= 4 && (
                  <Chip size="small" color="warning" label="Congestion Alert" />
                )}
              </div>
            )}

            {analytics.tracks?.length > 0 && (
              <div>
                <p className="text-sm font-semibold mb-1">Anonymous Movement Paths ({analytics.tracks.length} tracks)</p>
                <div className="max-h-40 overflow-y-auto text-xs border border-gray-200 dark:border-slate-700 rounded-lg divide-y divide-gray-100 dark:divide-slate-800">
                  {analytics.tracks.slice(0, 20).map((t) => {
                    const zonesText = Array.isArray(t.zonesVisited)
                      ? t.zonesVisited.join(' -> ')
                      : t.zonesVisited || '—';
                    const ptsCount = Array.isArray(t.path) ? t.path.length : t.path?.points?.length || 0;
                    return (
                      <div key={t.trackId} className="px-3 py-1.5 flex justify-between gap-2">
                        <span>Track #{t.trackId}</span>
                        <span>{zonesText || '—'}</span>
                        <span>
                          {t.dwellSeconds != null ? `${t.dwellSeconds}s` : '—'} ({ptsCount} pts)
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}

export default VideosPage;
