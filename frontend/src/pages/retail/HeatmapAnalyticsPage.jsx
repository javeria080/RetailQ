/**
 * RETAILQ - Heatmap Analytics Page
 */
import { useEffect, useRef, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Button, LinearProgress, MenuItem, Slider, TextField, ToggleButton, ToggleButtonGroup, Tooltip } from '@mui/material';
import VideocamOutlinedIcon from '@mui/icons-material/VideocamOutlined';
import LayersOutlinedIcon from '@mui/icons-material/LayersOutlined';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as ReTooltip } from 'recharts';
import { useThemeMode } from '../../context/ThemeModeContext.jsx';
import ResourcePage from '../../components/common/ResourcePage.jsx';
import { heatmapAnalyticsApi, videosApi } from '../../api/retail.api';
import useSelectOptions from '../../hooks/useSelectOptions';
import { formatDate } from '../../utils/retailConstants';

function HeatmapAnalyticsPage() {
  const { isDark } = useThemeMode();
  const { options: videoOptions } = useSelectOptions(videosApi.list, { labelKey: 'title' });
  const [zones, setZones] = useState([]);
  const [videos, setVideos] = useState([]);
  const [selectedVideoId, setSelectedVideoId] = useState('');
  const [fallbackGrid, setFallbackGrid] = useState(null);
  const [viewMode, setViewMode] = useState('thermal'); // 'thermal' | 'grid'
  const [overlayOpacity, setOverlayOpacity] = useState(0.68);
  const [previewFrameUrl, setPreviewFrameUrl] = useState(null);
  const [floorplanUrl, setFloorplanUrl] = useState(null);
  const thermalCanvasRef = useRef(null);
  const floorplanInputRef = useRef(null);

  useEffect(() => {
    heatmapAnalyticsApi.list({ limit: 50, sortBy: 'intensityScore', sortOrder: 'desc' }).then((r) => setZones(r.data?.data || [])).catch(() => {});
    videosApi
      .list({ limit: 25, status: 'PROCESSED', sortBy: 'createdAt', sortOrder: 'desc' })
      .then((r) => {
        const list = r.data?.data || [];
        setVideos(list);
        const withGrid = list.find((v) => Array.isArray(v.heatmapGrid) && v.heatmapGrid.length > 0) || list[0];
        if (withGrid) setSelectedVideoId(withGrid.id);
      })
      .catch(() => {});
  }, []);

  const selectedVideo = videos.find((v) => v.id === selectedVideoId);

  useEffect(() => {
    let active = true;
    let createdBlob = null;

    if (!selectedVideoId) {
      setFallbackGrid(null);
      setPreviewFrameUrl(null);
      return undefined;
    }
    if (Array.isArray(selectedVideo?.heatmapGrid) && selectedVideo.heatmapGrid.length > 0) {
      setFallbackGrid(selectedVideo.heatmapGrid);
    } else {
      videosApi
        .getResult(selectedVideoId)
        .then(({ data }) => {
          if (!active) return;
          const g = data?.data?.job?.analytics?.heatmapGrid || data?.data?.video?.heatmapGrid || null;
          setFallbackGrid(Array.isArray(g) && g.length > 0 ? g : null);
        })
        .catch(() => active && setFallbackGrid(null));
    }

    videosApi
      .getPreviewFrame(selectedVideoId)
      .then((url) => {
        if (!active) {
          URL.revokeObjectURL(url);
          return;
        }
        createdBlob = url;
        setPreviewFrameUrl(url);
      })
      .catch(() => active && setPreviewFrameUrl(null));

    return () => {
      active = false;
      if (createdBlob) URL.revokeObjectURL(createdBlob);
    };
  }, [selectedVideoId, selectedVideo]);

  useEffect(() => () => {
    if (floorplanUrl) URL.revokeObjectURL(floorplanUrl);
  }, [floorplanUrl]);

  const grid = Array.isArray(selectedVideo?.heatmapGrid) && selectedVideo.heatmapGrid.length > 0 ? selectedVideo.heatmapGrid : fallbackGrid;
  const gridMax = grid ? Math.max(1, ...grid.flat().map((n) => Number(n || 0))) : 1;

  useEffect(() => {
    const canvas = thermalCanvasRef.current;
    if (!canvas || !grid || viewMode !== 'thermal') return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const rows = grid.length;
    const cols = grid[0]?.length || 12;
    const cellW = w / cols;
    const cellH = h / rows;

    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const val = Number(grid[r]?.[c] || 0);
        if (val <= 0) continue;
        const norm = Math.min(1, val / gridMax);
        const cx = (c + 0.5) * cellW;
        const cy = (r + 0.5) * cellH;
        const radius = Math.max(cellW, cellH) * 1.35;
        const hue = Math.round((1 - norm) * 210); // cold blue (210) -> green -> yellow -> hot red (0)
        const grad = ctx.createRadialGradient(cx, cy, radius * 0.08, cx, cy, radius);
        grad.addColorStop(0, `hsla(${hue}, 95%, 52%, ${0.78 * norm + 0.14})`);
        grad.addColorStop(0.55, `hsla(${Math.min(240, hue + 25)}, 90%, 50%, ${0.42 * norm})`);
        grad.addColorStop(1, `hsla(${Math.min(240, hue + 40)}, 90%, 50%, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }, [grid, gridMax, viewMode, previewFrameUrl, floorplanUrl]);

  const chartData = Object.values(
    zones.reduce((acc, z) => {
      if (!acc[z.zoneName]) acc[z.zoneName] = { zoneName: z.zoneName, total: 0, count: 0 };
      acc[z.zoneName].total += Number(z.intensityScore || 0);
      acc[z.zoneName].count += 1;
      return acc;
    }, {})
  ).map((g) => ({
    zoneName: g.zoneName,
    avgIntensity: Number((g.total / g.count).toFixed(1)),
  }));

  const config = {
    title: 'Heatmap Analytics',
    description: 'In-store zone traffic intensity derived from processed CCTV footage.',
    resource: 'heatmap-analytics',
    entityLabel: 'Heatmap Record',
    api: heatmapAnalyticsApi,
    defaultSortBy: 'date',
    hideCreateButton: true,
    headerExtra: () => (
      <Button component={RouterLink} to="/videos" variant="outlined" startIcon={<VideocamOutlinedIcon />}>
        Analyze CCTV Video
      </Button>
    ),
    emptyValues: { videoId: '', zoneName: '', intensityScore: '', date: '' },
    columns: [
      { key: 'video', label: 'Video Source', render: (row) => row.video?.title || '—' },
      { key: 'zoneName', label: 'Zone', sortable: true },
      { key: 'intensityScore', label: 'Intensity Score', sortable: true },
      {
        key: 'avgDwellSeconds',
        label: 'Avg Dwell (s)',
        sortable: true,
        render: (row) => (row.avgDwellSeconds != null ? `${Number(row.avgDwellSeconds).toFixed(1)}s` : '—'),
      },
      { key: 'date', label: 'Date', sortable: true, render: (row) => formatDate(row.date) },
    ],
    formFields: [
      { name: 'videoId', label: 'Video Source', type: 'select', options: videoOptions, fullWidth: true },
      { name: 'zoneName', label: 'Zone Name', type: 'text', required: true, fullWidth: true },
      { name: 'intensityScore', label: 'Intensity Score', type: 'number', required: true, min: 0, step: '0.01' },
      { name: 'date', label: 'Date', type: 'date', required: true },
    ],
    beforeSubmit: (values) => ({
      ...values,
      videoId: values.videoId || null,
      intensityScore: Number(values.intensityScore),
    }),
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700">
          <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
            <div>
              <h2 className="text-sm font-semibold text-gray-800 dark:text-slate-100">
                Store Thermal Foot-Traffic Overlay
              </h2>
              <p className="text-xs text-gray-500 dark:text-slate-400">
                Translucent thermal heat density overlaid on CCTV frame or custom store floorplan
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <ToggleButtonGroup
                size="small"
                exclusive
                value={viewMode}
                onChange={(_e, v) => v && setViewMode(v)}
              >
                <ToggleButton value="thermal" className="!text-xs !py-0.5">
                  <LayersOutlinedIcon sx={{ fontSize: 15, mr: 0.5 }} /> Thermal Overlay
                </ToggleButton>
                <ToggleButton value="grid" className="!text-xs !py-0.5">
                  12×8 Grid
                </ToggleButton>
              </ToggleButtonGroup>
              <input
                ref={floorplanInputRef}
                type="file"
                hidden
                accept="image/*"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  if (floorplanUrl) URL.revokeObjectURL(floorplanUrl);
                  setFloorplanUrl(URL.createObjectURL(f));
                }}
              />
              <Button size="small" variant="outlined" onClick={() => floorplanInputRef.current?.click()}>
                {floorplanUrl ? 'Change Floorplan' : 'Upload Floorplan'}
              </Button>
              {videos.length > 0 && (
                <TextField
                  select
                  size="small"
                  value={selectedVideoId}
                  onChange={(e) => setSelectedVideoId(e.target.value)}
                  className="w-44"
                >
                  {videos.map((v) => (
                    <MenuItem key={v.id} value={v.id}>
                      {v.title}
                    </MenuItem>
                  ))}
                </TextField>
              )}
            </div>
          </div>

          {grid ? (
            viewMode === 'thermal' ? (
              <div className="space-y-2.5">
                <div className="relative w-full aspect-video rounded-xl overflow-hidden border border-gray-200 dark:border-slate-700 bg-slate-900 flex items-center justify-center">
                  {floorplanUrl || previewFrameUrl ? (
                    <img
                      src={floorplanUrl || previewFrameUrl}
                      alt="Store camera frame or floorplan background"
                      className="w-full h-full object-fill"
                    />
                  ) : (
                    <div className="text-xs text-slate-400">
                      Live preview unavailable — showing thermal canvas
                    </div>
                  )}
                  <canvas
                    ref={thermalCanvasRef}
                    width={640}
                    height={360}
                    className="absolute inset-0 w-full h-full pointer-events-none"
                    style={{ opacity: overlayOpacity }}
                  />
                </div>
                <div className="flex items-center justify-between gap-3 text-xs text-gray-500 dark:text-slate-400">
                  <span>Thermal opacity</span>
                  <Slider
                    size="small"
                    min={0.15}
                    max={1}
                    step={0.05}
                    value={overlayOpacity}
                    onChange={(_e, v) => setOverlayOpacity(v)}
                    className="max-w-[180px]"
                  />
                  <span className="text-[11px]">Cool (blue) → High traffic (red)</span>
                </div>
              </div>
            ) : (
              <div className="grid gap-1.5 p-3 rounded-xl border border-gray-100 dark:border-slate-700 bg-gray-50 dark:bg-slate-900">
                {grid.map((rowVals, rIdx) => (
                  <div key={rIdx} className="grid grid-cols-12 gap-1.5">
                    {rowVals.map((val, cIdx) => {
                      const intensity = Number(val || 0) / gridMax;
                      return (
                        <Tooltip key={cIdx} title={`Zone Cell (${cIdx + 1}, ${rIdx + 1}): ${val} detections`}>
                          <div
                            className="h-5 rounded transition-transform hover:scale-105"
                            style={{
                              backgroundColor:
                                intensity === 0
                                  ? isDark
                                    ? 'rgba(148, 163, 184, 0.14)'
                                    : 'rgba(148, 163, 184, 0.22)'
                                  : `rgba(124, 58, 237, ${Math.min(0.95, 0.2 + intensity * 0.78)})`,
                            }}
                          />
                        </Tooltip>
                      );
                    })}
                  </div>
                ))}
              </div>
            )
          ) : (
            <p className="text-sm text-gray-500 dark:text-slate-400 py-8 text-center">
              Upload &amp; process a CCTV video to populate the spatial thermal heatmap.
            </p>
          )}
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700">
          <h2 className="text-sm font-semibold text-gray-800 dark:text-slate-100 mb-1">Zone Intensity Overview</h2>
          <p className="text-xs text-gray-500 dark:text-slate-400 mb-3">Average zone activity percentage</p>
          {chartData.length > 0 ? (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#334155' : '#e5e7eb'} vertical={false} />
                <XAxis dataKey="zoneName" tick={{ fontSize: 12, fill: isDark ? '#94a3b8' : '#6b7280' }} />
                <YAxis unit="%" tick={{ fontSize: 12, fill: isDark ? '#94a3b8' : '#6b7280' }} />
                <ReTooltip
                  contentStyle={{
                    backgroundColor: isDark ? '#1e293b' : '#fff',
                    borderColor: isDark ? '#334155' : '#e5e7eb',
                    borderRadius: 8,
                  }}
                />
                <Bar
                  dataKey="avgIntensity"
                  name="Intensity (%)"
                  fill="#7c3aed"
                  radius={[6, 6, 0, 0]}
                  barSize={32}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <p className="text-sm text-gray-500 dark:text-slate-400 py-8 text-center">No zone records yet.</p>
          )}
        </div>
      </div>

      {zones.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {zones.slice(0, 6).map((z) => (
            <div key={z.id} className="min-w-0 p-4 rounded-xl bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 flex flex-col justify-between">
              <div className="flex justify-between gap-2 text-sm font-semibold mb-1.5">
                <span className="truncate">{z.zoneName}</span>
                <span className="shrink-0">{Number(z.intensityScore).toFixed(1)}%</span>
              </div>
              <LinearProgress variant="determinate" value={Math.min(100, Number(z.intensityScore || 0))} />
              <div className="flex justify-between gap-2 text-xs text-gray-500 dark:text-slate-400 mt-1.5">
                <span className="truncate">{z.video?.title || 'CCTV Source'}</span>
                {z.avgDwellSeconds != null && (
                  <span className="font-medium shrink-0">Avg dwell: {Number(z.avgDwellSeconds).toFixed(1)}s</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      <ResourcePage config={config} />
    </div>
  );
}

export default HeatmapAnalyticsPage;
