/**
 * RETAILQ - Tracking Analytics Page
 */
import { useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Button, Chip, MenuItem, TextField } from '@mui/material';
import VideocamOutlinedIcon from '@mui/icons-material/VideocamOutlined';
import ResourcePage from '../../components/common/ResourcePage.jsx';
import { trackingAnalyticsApi, videosApi } from '../../api/retail.api';
import useSelectOptions from '../../hooks/useSelectOptions';
import { TRACKING_OBJECT_TYPE_OPTIONS, formatDateTimeWithSeconds } from '../../utils/retailConstants';

const PATH_COLORS = ['#7c3aed', '#10b981', '#f59e0b', '#06b6d4', '#ec4899', '#6366f1'];

function inferZonesFromPath(path) {
  if (!Array.isArray(path) || !path.length) return '';
  const seen = [];
  for (const pt of path) {
    const x = Number(pt?.x ?? pt?.[0]);
    if (Number.isNaN(x)) continue;
    const zone = x < 0.33 ? 'Entrance' : x < 0.67 ? 'Aisles' : 'Checkout';
    if (!seen.includes(zone)) seen.push(zone);
  }
  return seen.join(' -> ');
}

function resolveDwellLabel(row) {
  if (row.dwellSeconds != null) return `${Number(row.dwellSeconds).toFixed(1)}s`;
  if (row.enteredAt && row.exitedAt) {
    const secs = Math.max(0, (new Date(row.exitedAt) - new Date(row.enteredAt)) / 1000);
    if (!Number.isNaN(secs)) return `${secs.toFixed(1)}s`;
  }
  return '—';
}

function TrackingAnalyticsPage() {
  const { options: videoOptions } = useSelectOptions(videosApi.list, { labelKey: 'title' });
  const [videos, setVideos] = useState([]);
  const [selectedVideoId, setSelectedVideoId] = useState('');
  const [tracks, setTracks] = useState([]);

  useEffect(() => {
    videosApi
      .list({ limit: 25, status: 'PROCESSED', sortBy: 'createdAt', sortOrder: 'desc' })
      .then((r) => {
        const list = r.data?.data || [];
        setVideos(list);
        if (list[0]) setSelectedVideoId(list[0].id);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!selectedVideoId) {
      setTracks([]);
      return;
    }
    trackingAnalyticsApi
      .list({ videoId: selectedVideoId, limit: 50, sortBy: 'enteredAt', sortOrder: 'desc' })
      .then(async (r) => {
        const dbTracks = r.data?.data || [];
        const hasCoords = dbTracks.some((t) => Array.isArray(t.path || t.pathCoordinates) && (t.path || t.pathCoordinates).length > 0);
        if (hasCoords) {
          setTracks(dbTracks);
          return;
        }
        try {
          const res = await videosApi.getResult(selectedVideoId);
          const jobTracks = res?.data?.data?.job?.analytics?.tracks || [];
          setTracks(jobTracks.length ? jobTracks : dbTracks);
        } catch {
          setTracks(dbTracks);
        }
      })
      .catch(() => {});
  }, [selectedVideoId]);

  const config = {
    title: 'Tracking Analytics',
    description: 'Anonymous ByteTrack movement paths detected in processed CCTV footage.',
    resource: 'tracking-analytics',
    entityLabel: 'Tracking Record',
    api: trackingAnalyticsApi,
    defaultSortBy: 'enteredAt',
    hideCreateButton: true,
    headerExtra: () => (
      <Button component={RouterLink} to="/videos" variant="outlined" startIcon={<VideocamOutlinedIcon />}>
        Analyze CCTV Video
      </Button>
    ),
    emptyValues: { videoId: '', objectType: 'PERSON', trackId: '', enteredAt: '', exitedAt: '' },
    columns: [
      { key: 'video', label: 'Video Source', render: (row) => row.video?.title || '—' },
      { key: 'objectType', label: 'Object Type', render: (row) => <Chip size="small" label={row.objectType} /> },
      { key: 'trackId', label: 'Track ID' },
      {
        key: 'zonesVisited',
        label: 'Zones Visited',
        render: (row) => {
          if (Array.isArray(row.zonesVisited)) return row.zonesVisited.join(' -> ') || '—';
          if (row.zonesVisited) return row.zonesVisited;
          return inferZonesFromPath(row.path || row.pathCoordinates) || '—';
        },
      },
      {
        key: 'dwellSeconds',
        label: 'Dwell (s)',
        render: (row) => resolveDwellLabel(row),
      },
      { key: 'enteredAt', label: 'Entered', sortable: true, render: (row) => formatDateTimeWithSeconds(row.enteredAt) },
      { key: 'exitedAt', label: 'Exited', render: (row) => formatDateTimeWithSeconds(row.exitedAt) },
    ],
    formFields: [
      { name: 'videoId', label: 'Video Source', type: 'select', options: videoOptions, fullWidth: true },
      { name: 'objectType', label: 'Object Type', type: 'select', options: TRACKING_OBJECT_TYPE_OPTIONS },
      { name: 'trackId', label: 'Track ID', type: 'text', required: true },
      { name: 'enteredAt', label: 'Entered At', type: 'datetime-local', required: true },
      { name: 'exitedAt', label: 'Exited At', type: 'datetime-local' },
    ],
    beforeSubmit: (values) => ({
      ...values,
      videoId: values.videoId || null,
      exitedAt: values.exitedAt || null,
    }),
  };

  return (
    <div className="space-y-5">
      <div className="p-5 rounded-2xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700">
        <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
          <div>
            <h2 className="text-sm font-semibold text-gray-800 dark:text-slate-100">Anonymous ByteTrack Trajectory Canvas</h2>
            <p className="text-xs text-gray-500 dark:text-slate-400">
              Normalized store floor zones (Entrance · Aisles · Checkout) with detected customer movement paths
            </p>
          </div>
          {videos.length > 0 && (
            <TextField
              select
              size="small"
              value={selectedVideoId}
              onChange={(e) => setSelectedVideoId(e.target.value)}
              className="w-56"
            >
              {videos.map((v) => (
                <MenuItem key={v.id} value={v.id}>
                  {v.title}
                </MenuItem>
              ))}
            </TextField>
          )}
        </div>

        <div className="rounded-xl border border-gray-100 dark:border-slate-700 bg-gray-50 dark:bg-slate-900 p-3">
          <svg viewBox="0 0 600 220" className="w-full h-56">
            <rect x="0" y="0" width="200" height="220" fill="rgba(16, 185, 129, 0.08)" stroke="rgba(16, 185, 129, 0.25)" />
            <text x="12" y="20" fill="#10b981" fontSize="11" fontWeight="600">Entrance</text>
            <rect x="200" y="0" width="200" height="220" fill="rgba(124, 58, 237, 0.08)" stroke="rgba(124, 58, 237, 0.25)" />
            <text x="212" y="20" fill="#7c3aed" fontSize="11" fontWeight="600">Aisles</text>
            <rect x="400" y="0" width="200" height="220" fill="rgba(245, 158, 11, 0.08)" stroke="rgba(245, 158, 11, 0.25)" />
            <text x="412" y="20" fill="#f59e0b" fontSize="11" fontWeight="600">Checkout</text>

            {tracks.map((tr, idx) => {
              const coords = Array.isArray(tr.path)
                ? tr.path
                : Array.isArray(tr.pathCoordinates)
                ? tr.pathCoordinates
                : [];
              if (!coords.length) return null;
              const pts = coords
                .map((pt) => `${Math.max(0, Math.min(1, Number(pt.x ?? pt[0] ?? 0))) * 600},${Math.max(0, Math.min(1, Number(pt.y ?? pt[1] ?? 0))) * 220}`)
                .join(' ');
              const color = PATH_COLORS[idx % PATH_COLORS.length];
              const last = coords[coords.length - 1];
              const lx = Math.max(0, Math.min(1, Number(last.x ?? last[0] ?? 0))) * 600;
              const ly = Math.max(0, Math.min(1, Number(last.y ?? last[1] ?? 0))) * 220;
              return (
                <g key={tr.id || tr.trackId || idx}>
                  <polyline fill="none" stroke={color} strokeWidth="2.5" strokeOpacity="0.85" points={pts} />
                  <circle cx={lx} cy={ly} r="4.5" fill={color} />
                </g>
              );
            })}
          </svg>
          {tracks.length === 0 && (
            <p className="text-xs text-gray-500 dark:text-slate-400 text-center pb-2">
              No movement paths recorded for this video yet.
            </p>
          )}
        </div>
      </div>

      <ResourcePage config={config} />
    </div>
  );
}

export default TrackingAnalyticsPage;
