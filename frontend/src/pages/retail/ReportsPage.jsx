/**
 * RETAILQ - Reports Page
 * Two ways a report gets here:
 *   1. "Generate Report": the server builds a REAL spreadsheet (xlsx or
 *      csv) from live sales / inventory / financial / analytics data for a
 *      chosen period, stores it, and links it automatically. Download it
 *      from the row's download button.
 *   2. "Add Report": register a link to a report produced elsewhere
 *      (manual title + File URL) - the original behaviour.
 */
import { useState } from 'react';
import { Button, Chip, CircularProgress, IconButton, MenuItem, TextField, Tooltip } from '@mui/material';
import AutoAwesomeOutlinedIcon from '@mui/icons-material/AutoAwesomeOutlined';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import OpenInNewOutlinedIcon from '@mui/icons-material/OpenInNewOutlined';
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

/** A generated report's fileUrl is the API download endpoint for that same report. */
const isGeneratedReport = (row) => !!row.fileUrl && row.fileUrl.endsWith(`/reports/${row.id}/download`);

/** Only http(s) links are rendered as clickable - never javascript: or data: URLs. */
const isSafeHttpUrl = (value) => {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch (err) {
    return false;
  }
};

function GenerateReportButton({ onGenerated }) {
  const { hasPermission } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ type: 'SALES_REPORT', format: 'xlsx', title: '', periodStart: '', periodEnd: '' });

  if (!hasPermission('reports:create')) return null;

  const set = (name) => (e) => setForm((prev) => ({ ...prev, [name]: e.target.value }));
  const usesPeriod = form.type !== 'INVENTORY_REPORT'; // inventory is a live snapshot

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
      toast.success('Report generated - use its download button to get the file');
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

  if (isGeneratedReport(row)) {
    const handleDownload = async () => {
      setDownloading(true);
      try {
        await reportsApi.download(row.id, row.title);
      } catch (err) {
        toast.error('Failed to download report');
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

const config = {
  title: 'Reports',
  description:
    'Generate real sales, inventory, financial and analytics reports as Excel/CSV files from live data - or register a link to a report made elsewhere.',
  resource: 'reports',
  entityLabel: 'Report',
  api: reportsApi,
  defaultSortBy: 'createdAt',
  emptyValues: { title: '', type: 'SALES_REPORT', fileUrl: '', periodStart: '', periodEnd: '' },
  headerExtra: ({ refresh }) => <GenerateReportButton onGenerated={refresh} />,
  extraActions: (row) => <ReportFileAction row={row} />,
  columns: [
    { key: 'title', label: 'Title', sortable: true },
    { key: 'type', label: 'Type', render: (row) => <Chip size="small" label={row.type.replace(/_/g, ' ')} /> },
    {
      key: 'source',
      label: 'Source',
      render: (row) =>
        isGeneratedReport(row) ? (
          <Chip size="small" color="success" variant="outlined" label="Generated file" />
        ) : (
          <Chip size="small" variant="outlined" label={row.fileUrl ? 'Linked' : 'No file'} />
        ),
    },
    { key: 'periodStart', label: 'From', render: (row) => formatUtcDate(row.periodStart) },
    { key: 'periodEnd', label: 'To', render: (row) => formatUtcDate(row.periodEnd) },
    { key: 'createdAt', label: 'Created', sortable: true, render: (row) => formatDate(row.createdAt) },
  ],
  formFields: [
    { name: 'title', label: 'Title', type: 'text', required: true, fullWidth: true },
    { name: 'type', label: 'Type', type: 'select', required: true, options: REPORT_TYPE_OPTIONS },
    {
      name: 'fileUrl',
      label: 'File URL',
      type: 'text',
      helperText: 'Link to a report made elsewhere. Use "Generate Report" to create the file automatically.',
    },
    { name: 'periodStart', label: 'Period Start', type: 'date' },
    { name: 'periodEnd', label: 'Period End', type: 'date' },
  ],
  beforeSubmit: (values) => ({
    ...values,
    periodStart: values.periodStart || null,
    periodEnd: values.periodEnd || null,
    fileUrl: values.fileUrl || null,
  }),
};

function ReportsPage() {
  return <ResourcePage config={config} />;
}

export default ReportsPage;
