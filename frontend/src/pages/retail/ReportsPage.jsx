/**
 * RETAILQ - Reports Page
 * Supports three ways to add/manage reports:
 *   1. "Generate Report": builds a real .xlsx / .csv / .pdf file from live
 *      Sales, Inventory, Financial, or Analytics data.
 *   2. "Add Report" -> "Upload File": uploads PDF, Excel, CSV, Word, or Image
 *      files directly to the server with type/size validation.
 *   3. "Add Report" -> "Link": registers an external http(s) report URL.
 * Edit allows attaching or replacing a file on existing rows (including "No file").
 */
import { useRef, useState } from 'react';
import {
  Button,
  Chip,
  CircularProgress,
  IconButton,
  MenuItem,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import AutoAwesomeOutlinedIcon from '@mui/icons-material/AutoAwesomeOutlined';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import OpenInNewOutlinedIcon from '@mui/icons-material/OpenInNewOutlined';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import LinkIcon from '@mui/icons-material/Link';
import toast from 'react-hot-toast';
import ResourcePage from '../../components/common/ResourcePage.jsx';
import Modal from '../../components/common/Modal.jsx';
import useAuth from '../../hooks/useAuth';
import { reportsApi } from '../../api/retail.api';
import { REPORT_TYPE_OPTIONS, formatDate, formatUtcDate } from '../../utils/retailConstants';

const GENERATABLE_TYPE_OPTIONS = REPORT_TYPE_OPTIONS.filter((o) => o.value !== 'CUSTOM');
const FORMAT_OPTIONS = [
  { value: 'xlsx', label: 'Excel workbook (.xlsx) - multiple sheets' },
  { value: 'csv', label: 'CSV (.csv) - detail table only' },
  { value: 'pdf', label: 'PDF document (.pdf) - formatted summary & detail' },
];

const ALLOWED_REPORT_EXTENSIONS = ['.pdf', '.xlsx', '.xls', '.csv', '.doc', '.docx', '.png', '.jpg', '.jpeg', '.webp', '.gif'];
const MAX_REPORT_FILE_MB = 25;

const isStoredServerFile = (row) => !!row.fileUrl && row.fileUrl.endsWith(`/reports/${row.id}/download`);

function getSourceLabel(row) {
  if (row.fileSource === 'GENERATED') return 'Generated file';
  if (row.fileSource === 'UPLOADED') return 'Uploaded file';
  if (isStoredServerFile(row)) return row.originalFileName ? 'Uploaded file' : 'Generated file';
  if (row.fileUrl) return 'Link';
  return 'No file';
}

/** Only http(s) links are rendered as clickable - never javascript: or data: URLs. */
const isSafeHttpUrl = (value) => {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
};

const toDateInput = (v) => {
  if (!v) return '';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
};

function GenerateReportButton({ onGenerated }) {
  const { hasPermission } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ type: 'SALES_REPORT', format: 'xlsx', title: '', periodStart: '', periodEnd: '' });

  if (!hasPermission('reports:create')) return null;

  const set = (name) => (e) => setForm((prev) => ({ ...prev, [name]: e.target.value }));
  const usesPeriod = form.type !== 'INVENTORY_REPORT';

  const handleGenerate = async () => {
    if (usesPeriod && form.periodStart && form.periodEnd && form.periodStart > form.periodEnd) {
      toast.error('Period start must be on or before period end');
      return;
    }

    setBusy(true);
    try {
      await reportsApi.generate({
        type: form.type,
        format: form.format,
        title: form.title.trim() || undefined,
        periodStart: usesPeriod && form.periodStart ? form.periodStart : undefined,
        periodEnd: usesPeriod && form.periodEnd ? form.periodEnd : undefined,
      });
      toast.success('Report generated — use the download button in the table to save it');
      setOpen(false);
      onGenerated();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to generate report');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button variant="outlined" startIcon={<AutoAwesomeOutlinedIcon />} onClick={() => setOpen(true)}>
        Generate Report
      </Button>

      <Modal open={open} onClose={() => !busy && setOpen(false)} title="Generate Report" maxWidth="sm">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4">
          <TextField select fullWidth margin="normal" label="Report type" value={form.type} onChange={set('type')}>
            {GENERATABLE_TYPE_OPTIONS.map((opt) => (
              <MenuItem key={opt.value} value={opt.value}>
                {opt.label}
              </MenuItem>
            ))}
          </TextField>
          <TextField select fullWidth margin="normal" label="File format" value={form.format} onChange={set('format')}>
            {FORMAT_OPTIONS.map((opt) => (
              <MenuItem key={opt.value} value={opt.value}>
                {opt.label}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            fullWidth
            margin="normal"
            label="Title (optional)"
            value={form.title}
            onChange={set('title')}
            className="sm:col-span-2"
            helperText="Leave blank for an automatic title"
          />
          {usesPeriod ? (
            <>
              <TextField
                fullWidth
                margin="normal"
                type="date"
                label="Period start"
                value={form.periodStart}
                onChange={set('periodStart')}
                InputLabelProps={{ shrink: true }}
              />
              <TextField
                fullWidth
                margin="normal"
                type="date"
                label="Period end"
                value={form.periodEnd}
                onChange={set('periodEnd')}
                InputLabelProps={{ shrink: true }}
              />
              <p className="sm:col-span-2 text-xs text-gray-400 dark:text-slate-500">
                Leave the dates empty to cover the last 30 days. Financial figures count completed sales only.
              </p>
            </>
          ) : (
            <p className="sm:col-span-2 text-xs text-gray-400 dark:text-slate-500">
              The inventory report is a snapshot of current stock levels, so it has no period.
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 mt-5">
          <Button onClick={() => setOpen(false)} color="inherit" disabled={busy}>
            Cancel
          </Button>
          <Button variant="contained" onClick={handleGenerate} disabled={busy}>
            {busy ? <CircularProgress size={18} color="inherit" /> : 'Generate'}
          </Button>
        </div>
      </Modal>
    </>
  );
}

function ReportFileAction({ row }) {
  const [downloading, setDownloading] = useState(false);

  if (isStoredServerFile(row)) {
    const handleDownload = async () => {
      setDownloading(true);
      try {
        await reportsApi.download(row.id, row.originalFileName || row.title);
      } catch (err) {
        toast.error(err.response?.data?.message || 'Failed to download report');
      } finally {
        setDownloading(false);
      }
    };

    return (
      <Tooltip title="Download report file">
        <span>
          <IconButton size="small" color="primary" onClick={handleDownload} disabled={downloading} aria-label="Download report">
            {downloading ? <CircularProgress size={16} /> : <DownloadOutlinedIcon fontSize="small" />}
          </IconButton>
        </span>
      </Tooltip>
    );
  }

  if (row.fileUrl && isSafeHttpUrl(row.fileUrl)) {
    return (
      <Tooltip title="Open linked report">
        <IconButton
          size="small"
          component="a"
          href={row.fileUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Open linked report"
        >
          <OpenInNewOutlinedIcon fontSize="small" />
        </IconButton>
      </Tooltip>
    );
  }

  return null;
}

function ReportFormModal({ open, mode, row, onClose, onSaved }) {
  const fileInputRef = useRef(null);
  const [title, setTitle] = useState(row?.title || '');
  const [type, setType] = useState(row?.type || 'SALES_REPORT');
  const [inputMode, setInputMode] = useState(
    row ? (isStoredServerFile(row) || !row.fileUrl ? 'upload' : 'link') : 'upload'
  );
  const [fileUrl, setFileUrl] = useState(row && !isStoredServerFile(row) ? row.fileUrl || '' : '');
  const [selectedFile, setSelectedFile] = useState(null);
  const [periodStart, setPeriodStart] = useState(toDateInput(row?.periodStart));
  const [periodEnd, setPeriodEnd] = useState(toDateInput(row?.periodEnd));
  const [saving, setSaving] = useState(false);

  const handlePickFile = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const ext = `.${(f.name.split('.').pop() || '').toLowerCase()}`;
    if (!ALLOWED_REPORT_EXTENSIONS.includes(ext)) {
      toast.error(`Unsupported file type "${ext}". Allowed: PDF, Excel, CSV, Word, Images`);
      e.target.value = '';
      return;
    }
    if (f.size > MAX_REPORT_FILE_MB * 1024 * 1024) {
      toast.error(`File exceeds maximum size of ${MAX_REPORT_FILE_MB}MB`);
      e.target.value = '';
      return;
    }
    setSelectedFile(f);
    if (!title.trim()) {
      setTitle(f.name.replace(/\.[^/.]+$/, ''));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim() || title.trim().length < 2) {
      toast.error('Title must be at least 2 characters');
      return;
    }
    if (periodStart && periodEnd && periodStart > periodEnd) {
      toast.error('Period start must be on or before period end');
      return;
    }
    if (mode === 'create' && inputMode === 'upload' && !selectedFile) {
      toast.error('Please choose a file to upload or switch to Link');
      return;
    }

    setSaving(true);
    try {
      if (inputMode === 'upload' && selectedFile) {
        const fd = new FormData();
        fd.append('file', selectedFile);
        fd.append('title', title.trim());
        fd.append('type', type);
        if (periodStart) fd.append('periodStart', periodStart);
        if (periodEnd) fd.append('periodEnd', periodEnd);

        if (mode === 'create') {
          await reportsApi.upload(fd);
          toast.success('Report uploaded successfully');
        } else {
          await reportsApi.attachFile(row.id, fd);
          toast.success('Report file attached successfully');
        }
      } else {
        const payload = {
          title: title.trim(),
          type,
          periodStart: periodStart || null,
          periodEnd: periodEnd || null,
          ...(inputMode === 'link' ? { fileUrl: fileUrl.trim() || null } : {}),
        };
        if (mode === 'create') {
          await reportsApi.create(payload);
          toast.success('Report created successfully');
        } else {
          await reportsApi.update(row.id, payload);
          toast.success('Report updated successfully');
        }
      }
      onClose();
      onSaved?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save report');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={() => !saving && onClose()} title={mode === 'create' ? 'Add Report' : 'Edit Report'} maxWidth="sm">
      <form onSubmit={handleSubmit} className="space-y-3" noValidate>
        <TextField
          fullWidth
          size="small"
          label="Title"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          disabled={saving}
        />

        <TextField select fullWidth size="small" label="Type" required value={type} onChange={(e) => setType(e.target.value)} disabled={saving}>
          {REPORT_TYPE_OPTIONS.map((opt) => (
            <MenuItem key={opt.value} value={opt.value}>
              {opt.label}
            </MenuItem>
          ))}
        </TextField>

        <div>
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-slate-400">
              Report Source
            </span>
            <ToggleButtonGroup
              size="small"
              exclusive
              value={inputMode}
              disabled={saving}
              onChange={(_e, val) => {
                if (val) setInputMode(val);
              }}
            >
              <ToggleButton value="upload">
                <UploadFileIcon sx={{ fontSize: 16, mr: 0.5 }} /> Upload File
              </ToggleButton>
              <ToggleButton value="link">
                <LinkIcon sx={{ fontSize: 16, mr: 0.5 }} /> Link
              </ToggleButton>
            </ToggleButtonGroup>
          </div>

          {inputMode === 'upload' ? (
            <div
              className="border-2 border-dashed border-gray-300 dark:border-slate-600 rounded-lg p-4 text-center cursor-pointer hover:border-primary-400 transition-colors"
              onClick={() => !saving && fileInputRef.current?.click()}
            >
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                accept={ALLOWED_REPORT_EXTENSIONS.join(',')}
                onChange={handlePickFile}
                disabled={saving}
              />
              {selectedFile ? (
                <div className="flex flex-col items-center gap-0.5">
                  <UploadFileIcon color="primary" />
                  <Typography variant="body2" className="font-medium">
                    {selectedFile.name}
                  </Typography>
                  <Typography variant="caption" className="text-gray-500 dark:text-slate-400">
                    {(selectedFile.size / 1024).toFixed(1)} KB — click to choose a different file
                  </Typography>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-1 text-gray-500 dark:text-slate-400">
                  <UploadFileIcon />
                  <Typography variant="body2">
                    {mode === 'edit' && row?.originalFileName
                      ? `Current file: ${row.originalFileName} — click to replace`
                      : mode === 'edit' && isStoredServerFile(row || {})
                      ? 'Stored server file exists — click to replace with an upload'
                      : 'Click to upload PDF, Excel (.xlsx/.xls), CSV, Word (.doc/.docx), or Image'}
                  </Typography>
                  <Typography variant="caption">Max size: {MAX_REPORT_FILE_MB}MB</Typography>
                </div>
              )}
            </div>
          ) : (
            <TextField
              fullWidth
              size="small"
              label="File URL"
              placeholder="https://example.com/report.pdf"
              value={fileUrl}
              onChange={(e) => setFileUrl(e.target.value)}
              disabled={saving}
              helperText="External http(s) link to a report hosted elsewhere."
            />
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <TextField
            fullWidth
            size="small"
            type="date"
            label="Period Start"
            value={periodStart}
            onChange={(e) => setPeriodStart(e.target.value)}
            InputLabelProps={{ shrink: true }}
            disabled={saving}
          />
          <TextField
            fullWidth
            size="small"
            type="date"
            label="Period End"
            value={periodEnd}
            onChange={(e) => setPeriodEnd(e.target.value)}
            InputLabelProps={{ shrink: true }}
            disabled={saving}
          />
        </div>

        <div className="flex justify-end gap-2 pt-3">
          <Button onClick={onClose} color="inherit" disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={saving}>
            {saving ? <CircularProgress size={18} color="inherit" /> : mode === 'create' ? 'Save Report' : 'Save Changes'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function ReportsPage() {
  const [refreshKey, setRefreshKey] = useState(0);
  const [formState, setFormState] = useState({ open: false, mode: 'create', row: null });

  const config = {
    title: 'Reports',
    description:
      'Generate real sales, inventory, financial and analytics files from live data, upload PDF/Excel/CSV/Word/Image files, or register external links.',
    resource: 'reports',
    entityLabel: 'Report',
    api: reportsApi,
    defaultSortBy: 'createdAt',
    emptyValues: { title: '', type: 'SALES_REPORT', fileUrl: '', periodStart: '', periodEnd: '' },
    onOpenCreate: () => setFormState({ open: true, mode: 'create', row: null }),
    onOpenEdit: (row) => setFormState({ open: true, mode: 'edit', row }),
    headerExtra: ({ refresh }) => <GenerateReportButton onGenerated={refresh} />,
    extraActions: (row) => <ReportFileAction row={row} />,
    columns: [
      { key: 'title', label: 'Title', sortable: true },
      {
        key: 'type',
        label: 'Type',
        render: (row) => <Chip size="small" label={row.type.replace(/_/g, ' ')} />,
        exportValue: (row) => row.type.replace(/_/g, ' '),
      },
      {
        key: 'source',
        label: 'Source',
        render: (row) => {
          const label = getSourceLabel(row);
          const color =
            label === 'Generated file'
              ? 'success'
              : label === 'Uploaded file'
              ? 'info'
              : label === 'No file'
              ? 'warning'
              : 'default';
          return <Chip size="small" color={color} variant="outlined" label={label} />;
        },
        exportValue: (row) => getSourceLabel(row),
      },
      { key: 'periodStart', label: 'From', render: (row) => formatUtcDate(row.periodStart) },
      { key: 'periodEnd', label: 'To', render: (row) => formatUtcDate(row.periodEnd) },
      { key: 'createdAt', label: 'Created', sortable: true, render: (row) => formatDate(row.createdAt) },
    ],
    exportColumns: [
      { key: 'title', label: 'Title' },
      { key: 'type', label: 'Type', exportValue: (row) => row.type.replace(/_/g, ' ') },
      { key: 'source', label: 'Source', exportValue: (row) => getSourceLabel(row) },
      { key: 'originalFileName', label: 'File Name', exportValue: (row) => row.originalFileName || row.fileUrl || '' },
      { key: 'periodStart', label: 'From', exportValue: (row) => formatUtcDate(row.periodStart) },
      { key: 'periodEnd', label: 'To', exportValue: (row) => formatUtcDate(row.periodEnd) },
      { key: 'createdAt', label: 'Created', exportValue: (row) => formatDate(row.createdAt) },
    ],
    formFields: [],
  };

  return (
    <>
      <ResourcePage config={config} refreshTrigger={refreshKey} />
      {formState.open && (
        <ReportFormModal
          open={formState.open}
          mode={formState.mode}
          row={formState.row}
          onClose={() => setFormState({ open: false, mode: 'create', row: null })}
          onSaved={() => setRefreshKey((k) => k + 1)}
        />
      )}
    </>
  );
}

export default ReportsPage;
