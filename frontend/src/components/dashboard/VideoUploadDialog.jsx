/**
 * RETAILQ - Video Source Dialog (Upload Video [Default], Live Camera / CCTV, Webcam)
 * Default mode preserves the exact existing "Upload Video" flow (stream file ->
 * cv-service -> background YOLO + ByteTrack analysis). Additional tabs add
 * saved RTSP/HTTP IP camera configuration + connection test + live stream start,
 * and Webcam testing (browser capture or local server camera index).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  CircularProgress,
  FormControlLabel,
  LinearProgress,
  MenuItem,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import VideocamOutlinedIcon from '@mui/icons-material/VideocamOutlined';
import LinkedCameraOutlinedIcon from '@mui/icons-material/LinkedCameraOutlined';
import CameraAltOutlinedIcon from '@mui/icons-material/CameraAltOutlined';
import WifiTetheringIcon from '@mui/icons-material/WifiTethering';
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import StopIcon from '@mui/icons-material/Stop';
import toast from 'react-hot-toast';
import Modal from '../common/Modal.jsx';
import { videosApi } from '../../api/retail.api';

const ALLOWED_EXTENSIONS = ['.mp4', '.avi', '.mov'];
const MAX_SIZE_MB = 500;

const ZONE_COLORS = {
  Entrance: { stroke: '#8b5cf6', fill: 'rgba(139, 92, 246, 0.22)' },
  Aisles: { stroke: '#10b981', fill: 'rgba(16, 185, 129, 0.22)' },
  Checkout: { stroke: '#f59e0b', fill: 'rgba(245, 158, 11, 0.22)' },
};

const ZONE_PRESETS = {
  default: {
    label: 'Default Store Layout (Entrance / Aisles / Checkout)',
    zones: {
      Entrance: [[0.0, 0.0], [0.34, 0.0], [0.34, 1.0], [0.0, 1.0]],
      Aisles: [[0.34, 0.0], [0.66, 0.0], [0.66, 1.0], [0.34, 1.0]],
      Checkout: [[0.66, 0.0], [1.0, 0.0], [1.0, 1.0], [0.66, 1.0]],
    },
    lineConfig: { p1: [0.34, 0.05], p2: [0.34, 0.95], inDirection: 'positive' },
  },
  wide_aisle: {
    label: 'Wide Showroom & Side Checkout',
    zones: {
      Entrance: [[0.0, 0.0], [0.28, 0.0], [0.28, 1.0], [0.0, 1.0]],
      Aisles: [[0.28, 0.0], [0.75, 0.0], [0.75, 1.0], [0.28, 1.0]],
      Checkout: [[0.75, 0.0], [1.0, 0.0], [1.0, 1.0], [0.75, 1.0]],
    },
    lineConfig: { p1: [0.28, 0.05], p2: [0.28, 0.95], inDirection: 'positive' },
  },
  front_counter: {
    label: 'Front Counter & Back Stockroom',
    zones: {
      Entrance: [[0.0, 0.65], [1.0, 0.65], [1.0, 1.0], [0.0, 1.0]],
      Aisles: [[0.0, 0.25], [0.65, 0.25], [0.65, 0.65], [0.0, 0.65]],
      Checkout: [[0.65, 0.0], [1.0, 0.0], [1.0, 0.65], [0.65, 0.65]],
    },
    lineConfig: { p1: [0.05, 0.65], p2: [0.95, 0.65], inDirection: 'negative' },
  },
};

function isAllowedFile(file) {
  const ext = `.${file.name.split('.').pop().toLowerCase()}`;
  return ALLOWED_EXTENSIONS.includes(ext);
}

function VideoUploadDialog({ open, onClose, onUploaded, initialMode = 'upload' }) {
  const fileInputRef = useRef(null);
  const svgRef = useRef(null);
  const videoPreviewRef = useRef(null);
  const mediaStreamRef = useRef(null);

  const [sourceMode, setSourceMode] = useState(initialMode); // 'upload' | 'live' | 'webcam'

  // Upload Video state (existing default)
  const [file, setFile] = useState(null);
  const [title, setTitle] = useState('');
  const [cameraLocation, setCameraLocation] = useState('');
  const [zonePreset, setZonePreset] = useState('default');
  const [zones, setZones] = useState(() => ZONE_PRESETS.default.zones);
  const [lineConfig, setLineConfig] = useState(() => ZONE_PRESETS.default.lineConfig);
  const [drawMode, setDrawMode] = useState('Entrance');
  const [lineDraftP1, setLineDraftP1] = useState(null);
  const [showCustomEditor, setShowCustomEditor] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);

  // Live Camera / CCTV state
  const [cameras, setCameras] = useState([]);
  const [selectedCameraId, setSelectedCameraId] = useState('');
  const [camName, setCamName] = useState('');
  const [camSourceType, setCamSourceType] = useState('RTSP');
  const [camUrl, setCamUrl] = useState('');
  const [camLocation, setCamLocation] = useState('');
  const [camUsername, setCamUsername] = useState('');
  const [camPassword, setCamPassword] = useState('');
  const [camHasSavedPassword, setCamHasSavedPassword] = useState(false);
  const [frameSkip, setFrameSkip] = useState(5);
  const [maxLiveFrames, setMaxLiveFrames] = useState(120);
  const [storeRawVideo, setStoreRawVideo] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [savingCam, setSavingCam] = useState(false);
  const [startingLive, setStartingLive] = useState(false);

  // Webcam state
  const [webcamIndex, setWebcamIndex] = useState('0');
  const [browserCamActive, setBrowserCamActive] = useState(false);
  const [browserCamError, setBrowserCamError] = useState('');
  const [capturingFrames, setCapturingFrames] = useState(false);
  const [captureSeconds, setCaptureSeconds] = useState(8);
  const [captureProgress, setCaptureProgress] = useState(0);

  const stopBrowserWebcam = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (videoPreviewRef.current) {
      videoPreviewRef.current.srcObject = null;
    }
    setBrowserCamActive(false);
  }, []);

  const loadCameras = useCallback(async () => {
    try {
      const { data } = await videosApi.listCameras();
      setCameras(data.data || []);
    } catch {
      setCameras([]);
    }
  }, []);

  useEffect(() => {
    if (open) {
      setSourceMode(initialMode || 'upload');
      loadCameras();
    } else {
      stopBrowserWebcam();
    }
  }, [open, initialMode, loadCameras, stopBrowserWebcam]);

  useEffect(() => () => stopBrowserWebcam(), [stopBrowserWebcam]);

  const reset = () => {
    setFile(null);
    setTitle('');
    setCameraLocation('');
    setZonePreset('default');
    setZones(ZONE_PRESETS.default.zones);
    setLineConfig(ZONE_PRESETS.default.lineConfig);
    setLineDraftP1(null);
    setShowCustomEditor(false);
    setProgress(0);
    setTestResult(null);
    setBrowserCamError('');
    setCaptureProgress(0);
    stopBrowserWebcam();
  };

  const applyPreset = (key) => {
    setZonePreset(key);
    const p = ZONE_PRESETS[key] || ZONE_PRESETS.default;
    setZones(p.zones);
    setLineConfig(p.lineConfig);
    setLineDraftP1(null);
  };

  const handleSvgClick = (e) => {
    if (uploading || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const nx = Math.min(1, Math.max(0, Number(((e.clientX - rect.left) / rect.width).toFixed(3))));
    const ny = Math.min(1, Math.max(0, Number(((e.clientY - rect.top) / rect.height).toFixed(3))));

    if (drawMode === 'line') {
      if (!lineDraftP1) {
        setLineDraftP1([nx, ny]);
      } else {
        setLineConfig((prev) => ({ ...prev, p1: lineDraftP1, p2: [nx, ny] }));
        setLineDraftP1(null);
      }
      return;
    }

    setZones((prev) => ({
      ...prev,
      [drawMode]: [...(prev[drawMode] || []), [nx, ny]],
    }));
  };

  const busy = uploading || testingConn || savingCam || startingLive || capturingFrames;

  const handleClose = () => {
    if (busy) return;
    reset();
    onClose();
  };

  const handleFileChange = (e) => {
    const selected = e.target.files?.[0];
    if (!selected) return;

    if (!isAllowedFile(selected)) {
      toast.error(`Unsupported file type. Allowed formats: ${ALLOWED_EXTENSIONS.join(', ')}`);
      e.target.value = '';
      return;
    }
    if (selected.size > MAX_SIZE_MB * 1024 * 1024) {
      toast.error(`File is too large. Maximum size is ${MAX_SIZE_MB}MB.`);
      e.target.value = '';
      return;
    }

    setFile(selected);
    if (!title) setTitle(selected.name.replace(/\.[^/.]+$/, ''));
  };

  const getValidZonesPayload = () => {
    const validZones = Object.fromEntries(
      Object.entries(zones).filter(([, pts]) => Array.isArray(pts) && pts.length >= 3)
    );
    return Object.keys(validZones).length ? validZones : undefined;
  };

  const handleUpload = async () => {
    if (!file) {
      toast.error('Select a video file first');
      return;
    }

    const validZones = getValidZonesPayload();
    const formData = new FormData();
    formData.append('file', file);
    if (title) formData.append('title', title);
    if (cameraLocation) formData.append('cameraLocation', cameraLocation);
    if (validZones) formData.append('zones', JSON.stringify(validZones));
    if (lineConfig?.p1 && lineConfig?.p2) formData.append('lineConfig', JSON.stringify(lineConfig));

    setUploading(true);
    setProgress(0);
    try {
      await videosApi.upload(formData, (evt) => {
        if (evt.total) setProgress(Math.round((evt.loaded / evt.total) * 100));
      });
      toast.success('Video uploaded — processing has started');
      reset();
      onClose();
      onUploaded?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to upload video');
    } finally {
      setUploading(false);
    }
  };

  const selectSavedCamera = (id) => {
    setSelectedCameraId(id);
    setTestResult(null);
    if (!id) {
      setCamName('');
      setCamSourceType('RTSP');
      setCamUrl('');
      setCamLocation('');
      setCamUsername('');
      setCamPassword('');
      setCamHasSavedPassword(false);
      setFrameSkip(5);
      setStoreRawVideo(false);
      return;
    }
    const cam = cameras.find((c) => c.id === id);
    if (!cam) return;
    setCamName(cam.name || '');
    setCamSourceType(cam.sourceType || 'RTSP');
    setCamUrl(cam.streamUrl || '');
    setCamLocation(cam.cameraLocation || '');
    setCamUsername(cam.username || '');
    setCamPassword('');
    setCamHasSavedPassword(Boolean(cam.hasPassword));
    setFrameSkip(cam.frameSkip || 5);
    setStoreRawVideo(Boolean(cam.storeRawVideo));
  };

  const handleTestLiveConnection = async (overridePayload = null) => {
    setTestingConn(true);
    setTestResult(null);
    try {
      const payload = overridePayload || {
        ...(selectedCameraId ? { cameraId: selectedCameraId } : {}),
        sourceType: camSourceType,
        streamUrl: camUrl.trim(),
        username: camUsername.trim() || null,
        ...(camPassword ? { password: camPassword } : {}),
      };
      if (!payload.cameraId && !payload.streamUrl && payload.sourceType !== 'WEBCAM') {
        toast.error('Enter a Stream URL first');
        setTestingConn(false);
        return;
      }
      const { data } = await videosApi.testCamera(payload);
      const res = data.data;
      setTestResult(res);
      if (res.ok) toast.success(res.message || 'Camera connection succeeded');
      else toast.error(res.message || 'Camera connection failed');
    } catch (err) {
      const msg = err.response?.data?.message || 'Camera connection test failed';
      setTestResult({ ok: false, message: msg });
      toast.error(msg);
    } finally {
      setTestingConn(false);
    }
  };

  const handleSaveCamera = async () => {
    if (!camName.trim() || !camUrl.trim()) {
      toast.error('Camera Name and Stream URL are required');
      return;
    }
    setSavingCam(true);
    try {
      const payload = {
        name: camName.trim(),
        sourceType: camSourceType,
        streamUrl: camUrl.trim(),
        cameraLocation: camLocation.trim() || null,
        username: camUsername.trim() || null,
        ...(camPassword ? { password: camPassword } : {}),
        frameSkip: Number(frameSkip) || 5,
        storeRawVideo,
        zonesConfig: getValidZonesPayload() || null,
        lineConfig: lineConfig?.p1 && lineConfig?.p2 ? lineConfig : null,
      };
      if (selectedCameraId) {
        const { data } = await videosApi.updateCamera(selectedCameraId, payload);
        toast.success('Camera configuration updated');
        setCamPassword('');
        setCamHasSavedPassword(Boolean(data.data?.hasPassword));
      } else {
        const { data } = await videosApi.createCamera(payload);
        toast.success('Camera configuration saved');
        setSelectedCameraId(data.data?.id || '');
        setCamPassword('');
        setCamHasSavedPassword(Boolean(data.data?.hasPassword));
      }
      await loadCameras();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save camera configuration');
    } finally {
      setSavingCam(false);
    }
  };

  const handleDeleteCamera = async () => {
    if (!selectedCameraId) return;
    setSavingCam(true);
    try {
      await videosApi.deleteCamera(selectedCameraId);
      toast.success('Saved camera removed');
      selectSavedCamera('');
      await loadCameras();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete camera');
    } finally {
      setSavingCam(false);
    }
  };

  const handleStartLiveStream = async (override = null) => {
    setStartingLive(true);
    try {
      const payload = override || {
        ...(selectedCameraId ? { cameraId: selectedCameraId } : {}),
        title: camName.trim() || undefined,
        sourceType: camSourceType,
        streamUrl: camUrl.trim(),
        cameraLocation: camLocation.trim() || null,
        username: camUsername.trim() || null,
        ...(camPassword ? { password: camPassword } : {}),
        frameSkip: Number(frameSkip) || 5,
        maxFrames: Number(maxLiveFrames) || 120,
        storeRawVideo,
        zones: getValidZonesPayload() || null,
        lineConfig: lineConfig?.p1 && lineConfig?.p2 ? lineConfig : null,
      };
      await videosApi.startStream(payload);
      toast.success('Live camera stream analysis started');
      reset();
      onClose();
      onUploaded?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not start live stream. Verify the camera is connected.');
    } finally {
      setStartingLive(false);
    }
  };

  const startBrowserWebcam = async () => {
    setBrowserCamError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setBrowserCamError('Browser webcam capture is not supported in this browser or requires HTTPS.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 960, height: 540 }, audio: false });
      mediaStreamRef.current = stream;
      setBrowserCamActive(true);
      setTimeout(() => {
        if (videoPreviewRef.current) {
          videoPreviewRef.current.srcObject = stream;
          videoPreviewRef.current.play().catch(() => {});
        }
      }, 50);
    } catch (err) {
      setBrowserCamError(
        err.name === 'NotAllowedError'
          ? 'Camera permission was denied. Allow webcam access in your browser or use Upload Video.'
          : 'No webcam device found or camera is in use by another app.'
      );
    }
  };

  const handleBrowserWebcamCapture = async () => {
    if (!videoPreviewRef.current || !browserCamActive) {
      toast.error('Start the browser webcam preview first');
      return;
    }
    const totalSamples = Math.max(3, Math.min(20, Number(captureSeconds) || 8));
    setCapturingFrames(true);
    setCaptureProgress(0);

    try {
      const canvas = document.createElement('canvas');
      const vid = videoPreviewRef.current;
      canvas.width = Math.min(vid.videoWidth || 640, 960);
      canvas.height = Math.round(canvas.width * ((vid.videoHeight || 480) / (vid.videoWidth || 640)));
      const ctx = canvas.getContext('2d');

      const frames = [];
      for (let i = 0; i < totalSamples; i += 1) {
        ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
        frames.push(canvas.toDataURL('image/jpeg', 0.8));
        setCaptureProgress(Math.round(((i + 1) / totalSamples) * 100));
        if (i < totalSamples - 1) {
          // eslint-disable-next-line no-await-in-loop
          await new Promise((r) => setTimeout(r, 900));
        }
      }

      await videosApi.webcamCapture({
        title: title.trim() || `Webcam Test (${new Date().toLocaleTimeString()})`,
        cameraLocation: cameraLocation.trim() || 'Webcam Test',
        frames,
        intervalSeconds: 1.0,
        zones: getValidZonesPayload() || null,
        lineConfig: lineConfig?.p1 && lineConfig?.p2 ? lineConfig : null,
      });

      toast.success('Webcam frames analyzed and synced to dashboard');
      reset();
      onClose();
      onUploaded?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to analyze webcam frames');
    } finally {
      setCapturingFrames(false);
    }
  };

  const renderZonesSection = () => (
    <>
      <div className="flex items-start gap-2 flex-wrap">
        <TextField
          select
          label="Store Zones Preset"
          fullWidth
          size="small"
          value={zonePreset}
          onChange={(e) => applyPreset(e.target.value)}
          disabled={busy}
          className="flex-1 min-w-[200px]"
          helperText="Preset populates Entrance / Aisles / Checkout polygons & entry line"
        >
          {Object.entries(ZONE_PRESETS).map(([key, item]) => (
            <MenuItem key={key} value={key}>
              {item.label}
            </MenuItem>
          ))}
        </TextField>
        <Button
          size="small"
          variant="outlined"
          onClick={() => setShowCustomEditor((v) => !v)}
          disabled={busy}
          className="!mt-0.5"
        >
          {showCustomEditor ? 'Hide Zone Drawer' : 'Customize Zones & Line'}
        </Button>
      </div>

      {showCustomEditor && (
        <div className="p-3 rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {['Entrance', 'Aisles', 'Checkout', 'line'].map((mode) => (
                <Button
                  key={mode}
                  size="small"
                  variant={drawMode === mode ? 'contained' : 'outlined'}
                  color={mode === 'line' ? 'secondary' : 'primary'}
                  onClick={() => {
                    setDrawMode(mode);
                    setLineDraftP1(null);
                  }}
                >
                  {mode === 'line' ? 'Entry/Exit Line' : `Draw ${mode}`}
                </Button>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {drawMode !== 'line' ? (
                <Button
                  size="small"
                  color="warning"
                  onClick={() => setZones((prev) => ({ ...prev, [drawMode]: [] }))}
                >
                  Clear {drawMode}
                </Button>
              ) : (
                <Button
                  size="small"
                  color="secondary"
                  onClick={() =>
                    setLineConfig((prev) => ({
                      ...prev,
                      inDirection: prev.inDirection === 'positive' ? 'negative' : 'positive',
                    }))
                  }
                >
                  Flip IN ({lineConfig.inDirection})
                </Button>
              )}
            </div>
          </div>
          <p className="text-[11px] text-gray-500 dark:text-slate-400">
            {drawMode === 'line'
              ? lineDraftP1
                ? 'Click second point to finish the virtual doorway counting line.'
                : 'Click two points on the frame canvas to place the directional Entry/Exit line.'
              : `Click points on the frame canvas to plot vertices for the "${drawMode}" polygon (${(zones[drawMode] || []).length} pts).`}
          </p>
          <svg
            ref={svgRef}
            viewBox="0 0 1 0.5625"
            onClick={handleSvgClick}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-900 cursor-crosshair select-none"
          >
            {Object.entries(zones).map(([name, pts]) => {
              if (!pts?.length) return null;
              const style = ZONE_COLORS[name] || ZONE_COLORS.Entrance;
              return (
                <g key={name}>
                  <polygon
                    points={pts.map(([x, y]) => `${x},${y * 0.5625}`).join(' ')}
                    fill={style.fill}
                    stroke={style.stroke}
                    strokeWidth="0.005"
                  />
                  {pts.map(([x, y], idx) => (
                    <circle key={idx} cx={x} cy={y * 0.5625} r="0.01" fill={style.stroke} />
                  ))}
                </g>
              );
            })}
            {lineConfig?.p1 && lineConfig?.p2 && (
              <g>
                <line
                  x1={lineConfig.p1[0]}
                  y1={lineConfig.p1[1] * 0.5625}
                  x2={lineConfig.p2[0]}
                  y2={lineConfig.p2[1] * 0.5625}
                  stroke="#ec4899"
                  strokeWidth="0.008"
                  strokeDasharray="0.02 0.01"
                />
                <circle cx={lineConfig.p1[0]} cy={lineConfig.p1[1] * 0.5625} r="0.012" fill="#ec4899" />
                <circle cx={lineConfig.p2[0]} cy={lineConfig.p2[1] * 0.5625} r="0.012" fill="#ec4899" />
              </g>
            )}
            {lineDraftP1 && (
              <circle cx={lineDraftP1[0]} cy={lineDraftP1[1] * 0.5625} r="0.014" fill="#f43f5e" />
            )}
          </svg>
        </div>
      )}
    </>
  );

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={
        sourceMode === 'upload'
          ? 'Upload CCTV Video'
          : sourceMode === 'live'
          ? 'Live Camera / CCTV Source'
          : 'Webcam Testing Source'
      }
      maxWidth={showCustomEditor || sourceMode !== 'upload' ? 'md' : 'sm'}
    >
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-gray-100 dark:border-slate-700">
          <span className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-slate-400">
            Video Source
          </span>
          <ToggleButtonGroup
            size="small"
            exclusive
            value={sourceMode}
            disabled={busy}
            onChange={(_e, val) => {
              if (!val) return;
              if (val !== 'webcam') stopBrowserWebcam();
              setSourceMode(val);
            }}
          >
            <ToggleButton value="upload">
              <UploadFileIcon sx={{ fontSize: 16, mr: 0.6 }} /> Upload Video
            </ToggleButton>
            <ToggleButton value="live">
              <LinkedCameraOutlinedIcon sx={{ fontSize: 16, mr: 0.6 }} /> Live Camera / CCTV
            </ToggleButton>
            <ToggleButton value="webcam">
              <CameraAltOutlinedIcon sx={{ fontSize: 16, mr: 0.6 }} /> Webcam
            </ToggleButton>
          </ToggleButtonGroup>
        </div>

        {sourceMode === 'upload' && (
          <>
            <div
              className="border-2 border-dashed border-gray-300 dark:border-slate-600 rounded-lg p-6 text-center cursor-pointer hover:border-primary-400 transition-colors"
              onClick={() => !uploading && fileInputRef.current?.click()}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".mp4,.avi,.mov,video/mp4,video/avi,video/quicktime,video/x-msvideo"
                className="hidden"
                onChange={handleFileChange}
                disabled={uploading}
              />
              {file ? (
                <div className="flex flex-col items-center gap-1">
                  <VideocamOutlinedIcon color="primary" />
                  <Typography variant="body2" className="font-medium">
                    {file.name}
                  </Typography>
                  <Typography variant="caption" className="text-gray-500 dark:text-slate-400">
                    {(file.size / (1024 * 1024)).toFixed(1)} MB
                  </Typography>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-1 text-gray-500 dark:text-slate-400">
                  <UploadFileIcon />
                  <Typography variant="body2">Click to select a video (MP4, AVI, or MOV, up to {MAX_SIZE_MB}MB)</Typography>
                </div>
              )}
            </div>

            <TextField
              label="Title"
              fullWidth
              size="small"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={uploading}
            />
            <TextField
              label="Camera Location"
              fullWidth
              size="small"
              value={cameraLocation}
              onChange={(e) => setCameraLocation(e.target.value)}
              disabled={uploading}
              placeholder="e.g. Front Entrance, Aisle 3"
            />

            {renderZonesSection()}

            {uploading && (
              <div>
                <LinearProgress variant="determinate" value={progress} />
                <Typography variant="caption" className="text-gray-500 dark:text-slate-400 mt-1 block">
                  Uploading… {progress}%
                </Typography>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button onClick={handleClose} disabled={uploading}>
                Cancel
              </Button>
              <Button variant="contained" onClick={handleUpload} disabled={uploading || !file}>
                {uploading ? 'Uploading…' : 'Upload & Process'}
              </Button>
            </div>
          </>
        )}

        {sourceMode === 'live' && (
          <>
            <Alert severity="info" className="text-xs">
              Privacy-first CCTV analytics: counts visitors and tracks anonymous movement paths only (no face recognition).
              Raw live video is NOT stored unless explicitly enabled below.
            </Alert>

            {cameras.length > 0 && (
              <div className="flex items-center gap-2">
                <TextField
                  select
                  fullWidth
                  size="small"
                  label="Saved Camera Configurations"
                  value={selectedCameraId}
                  onChange={(e) => selectSavedCamera(e.target.value)}
                  disabled={busy}
                >
                  <MenuItem value="">— Configure a new camera —</MenuItem>
                  {cameras.map((c) => (
                    <MenuItem key={c.id} value={c.id}>
                      {c.name} ({c.sourceType} · {c.streamUrl})
                    </MenuItem>
                  ))}
                </TextField>
                {selectedCameraId && (
                  <Button color="error" size="small" startIcon={<DeleteOutlineIcon />} onClick={handleDeleteCamera} disabled={busy}>
                    Delete
                  </Button>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <TextField
                label="Camera Name"
                size="small"
                required
                value={camName}
                onChange={(e) => setCamName(e.target.value)}
                disabled={busy}
                placeholder="e.g. Main Entrance Cam 1"
              />
              <TextField
                select
                label="Stream Protocol"
                size="small"
                value={camSourceType}
                onChange={(e) => setCamSourceType(e.target.value)}
                disabled={busy}
              >
                <MenuItem value="RTSP">RTSP CCTV Stream (rtsp://...)</MenuItem>
                <MenuItem value="HTTP">HTTP / IP Webcam (http://...)</MenuItem>
              </TextField>
              <TextField
                label="Stream URL"
                size="small"
                required
                className="sm:col-span-2"
                value={camUrl}
                onChange={(e) => {
                  setCamUrl(e.target.value);
                  setTestResult(null);
                }}
                disabled={busy}
                placeholder="rtsp://192.168.1.50:554/stream1 or http://192.168.1.25:8080/video"
                helperText="Credentials are stored encrypted and never displayed in plain text."
              />
              <TextField
                label="Camera Location (optional)"
                size="small"
                value={camLocation}
                onChange={(e) => setCamLocation(e.target.value)}
                disabled={busy}
                placeholder="e.g. Entrance Door, Checkout Counter"
              />
              <div className="grid grid-cols-2 gap-2">
                <TextField
                  label="Process Every Nth Frame"
                  type="number"
                  size="small"
                  value={frameSkip}
                  onChange={(e) => setFrameSkip(e.target.value)}
                  disabled={busy}
                  inputProps={{ min: 1, max: 60 }}
                />
                <TextField
                  label="Max Sampled Frames"
                  type="number"
                  size="small"
                  value={maxLiveFrames}
                  onChange={(e) => setMaxLiveFrames(e.target.value)}
                  disabled={busy}
                  inputProps={{ min: 5, max: 1000 }}
                />
              </div>
              <TextField
                label="Username (optional)"
                size="small"
                value={camUsername}
                onChange={(e) => setCamUsername(e.target.value)}
                disabled={busy}
                autoComplete="off"
              />
              <TextField
                label={camHasSavedPassword ? 'Password (saved encrypted — leave blank to keep)' : 'Password (optional)'}
                type="password"
                size="small"
                value={camPassword}
                onChange={(e) => setCamPassword(e.target.value)}
                disabled={busy}
                autoComplete="new-password"
              />
            </div>

            <FormControlLabel
              control={
                <Checkbox
                  size="small"
                  checked={storeRawVideo}
                  onChange={(e) => setStoreRawVideo(e.target.checked)}
                  disabled={busy}
                />
              }
              label={
                <span className="text-xs text-gray-600 dark:text-slate-300">
                  Explicitly store temporary raw video clip (disabled by default for privacy)
                </span>
              }
            />

            {renderZonesSection()}

            {testResult && (
              <Alert severity={testResult.ok ? 'success' : 'error'}>
                <div className="text-sm font-medium">{testResult.message}</div>
                {testResult.redactedUrl && (
                  <div className="text-xs opacity-80 mt-0.5">
                    Source: {testResult.redactedUrl}
                    {testResult.latencyMs != null ? ` · ${testResult.latencyMs}ms` : ''}
                  </div>
                )}
              </Alert>
            )}

            <div className="flex flex-wrap justify-between gap-2 pt-2">
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outlined"
                  startIcon={testingConn ? <CircularProgress size={16} /> : <WifiTetheringIcon />}
                  onClick={() => handleTestLiveConnection()}
                  disabled={busy}
                >
                  {testingConn ? 'Testing…' : 'Test Connection'}
                </Button>
                <Button
                  variant="outlined"
                  startIcon={<SaveOutlinedIcon />}
                  onClick={handleSaveCamera}
                  disabled={busy}
                >
                  {selectedCameraId ? 'Update Camera' : 'Save Camera'}
                </Button>
              </div>
              <div className="flex gap-2">
                <Button onClick={handleClose} disabled={busy}>
                  Cancel
                </Button>
                <Button
                  variant="contained"
                  startIcon={startingLive ? <CircularProgress size={16} color="inherit" /> : <PlayArrowIcon />}
                  onClick={() => handleStartLiveStream()}
                  disabled={busy || (!selectedCameraId && !camUrl.trim())}
                >
                  {startingLive ? 'Connecting…' : 'Start Live Analysis'}
                </Button>
              </div>
            </div>
          </>
        )}

        {sourceMode === 'webcam' && (
          <>
            <Alert severity="info" className="text-xs">
              Webcam Testing Mode: counts and tracks movement only using the same YOLO + ByteTrack pipeline. No face
              recognition and no raw video file is stored.
            </Alert>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <TextField
                label="Session Title"
                size="small"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={busy}
                placeholder="e.g. Webcam Store Test"
              />
              <TextField
                label="Camera Location"
                size="small"
                value={cameraLocation}
                onChange={(e) => setCameraLocation(e.target.value)}
                disabled={busy}
                placeholder="e.g. Demo Desk"
              />
            </div>

            <div className="p-3.5 rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-900/60 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-gray-800 dark:text-slate-100">Browser Webcam Capture</p>
                  <p className="text-xs text-gray-500 dark:text-slate-400">
                    Works directly in your browser without needing a camera attached to the server.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {!browserCamActive ? (
                    <Button size="small" variant="outlined" startIcon={<VideocamOutlinedIcon />} onClick={startBrowserWebcam} disabled={busy}>
                      Enable Preview
                    </Button>
                  ) : (
                    <Button size="small" variant="outlined" color="warning" startIcon={<StopIcon />} onClick={stopBrowserWebcam} disabled={busy}>
                      Stop Preview
                    </Button>
                  )}
                </div>
              </div>

              {browserCamError && <Alert severity="warning">{browserCamError}</Alert>}

              {browserCamActive && (
                <div className="space-y-2.5">
                  <video ref={videoPreviewRef} muted playsInline className="w-full max-h-56 rounded-lg bg-black object-contain" />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <TextField
                      select
                      size="small"
                      label="Sample Frames"
                      value={captureSeconds}
                      onChange={(e) => setCaptureSeconds(Number(e.target.value))}
                      disabled={busy}
                      className="w-40"
                    >
                      <MenuItem value={5}>5 frames (~5s)</MenuItem>
                      <MenuItem value={8}>8 frames (~8s)</MenuItem>
                      <MenuItem value={15}>15 frames (~15s)</MenuItem>
                    </TextField>
                    <Button
                      variant="contained"
                      startIcon={capturingFrames ? <CircularProgress size={16} color="inherit" /> : <PlayArrowIcon />}
                      onClick={handleBrowserWebcamCapture}
                      disabled={busy}
                    >
                      {capturingFrames ? `Capturing (${captureProgress}%)` : 'Capture & Analyze'}
                    </Button>
                  </div>
                  {capturingFrames && <LinearProgress variant="determinate" value={captureProgress} />}
                </div>
              )}
            </div>

            <div className="p-3.5 rounded-xl border border-gray-200 dark:border-slate-700 space-y-2.5">
              <p className="text-sm font-semibold text-gray-800 dark:text-slate-100">Server Local Webcam (Optional)</p>
              <p className="text-xs text-gray-500 dark:text-slate-400">
                Opens a USB/built-in camera directly on the machine running CV Service (fails gracefully on headless cloud servers).
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <TextField
                  label="Device Index"
                  size="small"
                  value={webcamIndex}
                  onChange={(e) => setWebcamIndex(e.target.value)}
                  disabled={busy}
                  className="w-32"
                />
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={testingConn ? <CircularProgress size={15} /> : <WifiTetheringIcon />}
                  onClick={() => handleTestLiveConnection({ sourceType: 'WEBCAM', streamUrl: webcamIndex || '0' })}
                  disabled={busy}
                >
                  Test Server Webcam
                </Button>
                <Button
                  size="small"
                  variant="contained"
                  color="secondary"
                  startIcon={<PlayArrowIcon />}
                  onClick={() =>
                    handleStartLiveStream({
                      title: title.trim() || `Server Webcam #${webcamIndex || '0'}`,
                      sourceType: 'WEBCAM',
                      streamUrl: webcamIndex || '0',
                      cameraLocation: cameraLocation.trim() || 'Local Webcam',
                      frameSkip: Number(frameSkip) || 5,
                      maxFrames: 60,
                      storeRawVideo: false,
                      zones: getValidZonesPayload() || null,
                      lineConfig: lineConfig?.p1 && lineConfig?.p2 ? lineConfig : null,
                    })
                  }
                  disabled={busy}
                >
                  Start Server Stream
                </Button>
              </div>
              {testResult && (
                <Alert severity={testResult.ok ? 'success' : 'error'}>{testResult.message}</Alert>
              )}
            </div>

            {renderZonesSection()}

            <div className="flex justify-end pt-1">
              <Button onClick={handleClose} disabled={busy}>
                Close
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

export default VideoUploadDialog;
