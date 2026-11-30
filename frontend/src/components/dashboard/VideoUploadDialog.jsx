/**
 * RETAILQ - Video Upload Dialog
 * The primary way videos enter RETAILQ: pick a CCTV/store video file,
 * upload it (backend proxies to the cv-service), and the row appears
 * in the Videos table with live status (VideosPage polls for updates).
 */
import { useRef, useState } from 'react';
import { Button, TextField, LinearProgress, Typography, MenuItem } from '@mui/material';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import VideocamOutlinedIcon from '@mui/icons-material/VideocamOutlined';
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

function VideoUploadDialog({ open, onClose, onUploaded }) {
  const fileInputRef = useRef(null);
  const svgRef = useRef(null);
  const [file, setFile] = useState(null);
  const [title, setTitle] = useState('');
  const [cameraLocation, setCameraLocation] = useState('');
  const [zonePreset, setZonePreset] = useState('default');
  const [zones, setZones] = useState(() => ZONE_PRESETS.default.zones);
  const [lineConfig, setLineConfig] = useState(() => ZONE_PRESETS.default.lineConfig);
  const [drawMode, setDrawMode] = useState('Entrance'); // 'Entrance' | 'Aisles' | 'Checkout' | 'line'
  const [lineDraftP1, setLineDraftP1] = useState(null);
  const [showCustomEditor, setShowCustomEditor] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);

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

  const handleClose = () => {
    if (uploading) return; // don't let the dialog close mid-upload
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

  const handleUpload = async () => {
    if (!file) {
      toast.error('Select a video file first');
      return;
    }

    const validZones = Object.fromEntries(
      Object.entries(zones).filter(([, pts]) => Array.isArray(pts) && pts.length >= 3)
    );
    const formData = new FormData();
    formData.append('file', file);
    if (title) formData.append('title', title);
    if (cameraLocation) formData.append('cameraLocation', cameraLocation);
    if (Object.keys(validZones).length) formData.append('zones', JSON.stringify(validZones));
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

  return (
    <Modal open={open} onClose={handleClose} title="Upload CCTV Video" maxWidth={showCustomEditor ? 'md' : 'sm'}>
      <div className="space-y-4">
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
        <div className="flex items-start gap-2 flex-wrap">
          <TextField
            select
            label="Store Zones Preset"
            fullWidth
            size="small"
            value={zonePreset}
            onChange={(e) => applyPreset(e.target.value)}
            disabled={uploading}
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
            disabled={uploading}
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
      </div>
    </Modal>
  );
}

export default VideoUploadDialog;
