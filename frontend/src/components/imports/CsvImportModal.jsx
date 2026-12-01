/**
 * RETAILQ - Reusable Flexible CSV/Excel Import Panel & Modal
 * Shared by ImportCenterPage, SalesPage, ProductsPage, InventoryPage,
 * and CustomersPage so every import entry point supports:
 *  - File upload (.csv, .xlsx, .xls) or remote http(s) URL
 *  - Smart auto column mapping + interactive manual override dropdowns
 *  - Missing optional field defaults + duplicate acceptance summary
 *  - Auto-created product/category preview badges + row-level errors
 *  - Live progress polling and completion callback to refresh tables
 */
import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Chip,
  CircularProgress,
  Collapse,
  LinearProgress,
  MenuItem,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
} from '@mui/material';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import LinkIcon from '@mui/icons-material/Link';
import DownloadIcon from '@mui/icons-material/Download';
import DatasetIcon from '@mui/icons-material/Dataset';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ErrorIcon from '@mui/icons-material/Error';
import TuneIcon from '@mui/icons-material/Tune';
import RefreshIcon from '@mui/icons-material/Refresh';
import toast from 'react-hot-toast';
import Modal from '../common/Modal.jsx';
import importsApi from '../../api/imports.api';
import { StatusChipColor } from '../../utils/retailConstants';

const POLL_INTERVAL_MS = 1500;

export function ImportWorkflowPanel({ activeType, onCompleted }) {
  const [importMode, setImportMode] = useState('file'); // 'file' | 'url'
  const [inventoryMode, setInventoryMode] = useState('add'); // 'add' | 'set'
  const [file, setFile] = useState(null);
  const [fileUrl, setFileUrl] = useState('');
  const fileInputRef = useRef(null);

  const [previewLoading, setPreviewLoading] = useState(false);
  const [preview, setPreview] = useState(null);
  const [showMapper, setShowMapper] = useState(false);
  const [columnMapping, setColumnMapping] = useState({});

  const [executing, setExecuting] = useState(false);
  const [currentLog, setCurrentLog] = useState(null);
  const [demoDays, setDemoDays] = useState(30);
  const [demoStartDate, setDemoStartDate] = useState('');
  const [demoEndDate, setDemoEndDate] = useState('');
  const [lastDemoBatch, setLastDemoBatch] = useState(null);
  const pollRef = useRef(null);

  const stopPolling = () => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  useEffect(() => () => stopPolling(), []);

  const buildDemoParams = () => {
    if (demoStartDate && demoEndDate) {
      return { startDate: demoStartDate, endDate: demoEndDate };
    }
    return { days: demoDays };
  };

  const startPolling = (logId) => {
    stopPolling();
    pollRef.current = setInterval(async () => {
      try {
        const { data } = await importsApi.getLog(logId);
        const log = data.data;
        setCurrentLog(log);
        if (['COMPLETED', 'FAILED', 'ROLLED_BACK'].includes(log.status)) {
          stopPolling();
          setExecuting(false);
          if (onCompleted) onCompleted(log);
          if (log.status === 'COMPLETED') {
            const summary = log.errorLog?.summary || {};
            const extra = [];
            if (summary.autoCreatedCount) extra.push(`${summary.autoCreatedCount} auto-created`);
            if (summary.duplicatesAccepted) extra.push(`${summary.duplicatesAccepted} duplicates accepted`);
            toast.success(
              `Import finished: ${log.importedRows} imported` +
                (extra.length ? ` (${extra.join(', ')})` : '') +
                (log.failedRows ? `, ${log.failedRows} failed` : '')
            );
          } else if (log.status === 'FAILED') {
            toast.error('Import failed. Check the error log below.');
          }
        }
      } catch (_err) {
        stopPolling();
        setExecuting(false);
      }
    }, POLL_INTERVAL_MS);
  };

  const handleDownloadTemplate = async () => {
    try {
      await importsApi.downloadTemplate(activeType);
    } catch (_err) {
      toast.error('Failed to download template');
    }
  };

  const handleDownloadDemoDataset = async () => {
    try {
      const info = await importsApi.downloadDemoDataset(activeType, activeType === 'SALES' ? buildDemoParams() : {});
      setLastDemoBatch(info);
      toast.success(info?.batchId ? `Fresh demo CSV downloaded (${info.batchId})` : 'Demo dataset downloaded');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to generate demo dataset');
    }
  };

  const handleImportDemoDirect = async () => {
    setExecuting(true);
    setCurrentLog(null);
    try {
      const { data } = await importsApi.importDemoDataset(activeType, {
        skipDuplicates: false,
        ...(activeType === 'SALES' ? buildDemoParams() : {}),
      });
      setCurrentLog(data.data);
      startPolling(data.data.id);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to import demo dataset');
      setExecuting(false);
    }
  };

  const handleFileChange = (e) => {
    setFile(e.target.files?.[0] || null);
    setPreview(null);
    setColumnMapping({});
    setShowMapper(false);
  };

  const hasSource = importMode === 'file' ? !!file : !!fileUrl.trim();

  const runPreview = async (overrideMapping = null) => {
    if (importMode === 'file' && !file) {
      toast.error('Please choose a CSV or Excel file first');
      return;
    }
    if (importMode === 'url' && !fileUrl.trim()) {
      toast.error('Please enter a CSV or Excel file URL first');
      return;
    }
    const activeMap = overrideMapping !== null ? overrideMapping : columnMapping;
    setPreviewLoading(true);
    try {
      const opts = {
        columnMapping: Object.keys(activeMap).length ? activeMap : undefined,
        inventoryMode: activeType === 'INVENTORY' ? inventoryMode : undefined,
      };
      const { data } =
        importMode === 'url'
          ? await importsApi.previewUrl(activeType, fileUrl.trim(), opts)
          : await importsApi.preview(activeType, file, opts);
      const pv = data.data;
      setPreview(pv);
      if (pv.missingColumns?.length > 0) {
        setShowMapper(true);
      }
      if (pv.mappingSummary?.fieldMappings) {
        const nextMap = {};
        pv.mappingSummary.fieldMappings.forEach((fm) => {
          nextMap[fm.field] = fm.sourceColumn || '__IGNORE__';
        });
        setColumnMapping(nextMap);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to preview file');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleExecute = async () => {
    if (!hasSource) {
      toast.error('Please choose a CSV/Excel file or URL first');
      return;
    }
    setExecuting(true);
    setCurrentLog(null);
    try {
      const opts = {
        skipDuplicates: false,
        columnMapping: Object.keys(columnMapping).length ? columnMapping : undefined,
        inventoryMode: activeType === 'INVENTORY' ? inventoryMode : undefined,
      };
      const { data } =
        importMode === 'url'
          ? await importsApi.executeUrl(activeType, fileUrl.trim(), opts)
          : await importsApi.execute(activeType, file, opts);
      setCurrentLog(data.data);
      startPolling(data.data.id);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to start import');
      setExecuting(false);
    }
  };

  const progressPercent = currentLog?.totalRows
    ? Math.min(100, Math.round((currentLog.processedRows / currentLog.totalRows) * 100))
    : 0;
  const logSummary = currentLog?.errorLog?.summary || {};
  const importableCount = preview ? preview.validRows + (preview.duplicatesAccepted ?? preview.duplicateRows ?? 0) : 0;

  return (
    <div className="space-y-5">
      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-5 grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div>
          <p className="text-sm font-semibold text-gray-700 dark:text-slate-300 mb-2">
            1. Template or Fresh Demo Dataset
          </p>
          {activeType === 'SALES' && (
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <TextField
                select
                size="small"
                label="Date Range"
                value={demoDays}
                onChange={(e) => {
                  setDemoDays(Number(e.target.value));
                  setDemoStartDate('');
                  setDemoEndDate('');
                }}
                className="w-36"
              >
                <MenuItem value={14}>Last 14 Days</MenuItem>
                <MenuItem value={30}>Last 30 Days</MenuItem>
                <MenuItem value={60}>Last 60 Days</MenuItem>
                <MenuItem value={90}>Last 90 Days</MenuItem>
              </TextField>
              <TextField
                size="small"
                type="date"
                label="Custom From"
                value={demoStartDate}
                onChange={(e) => setDemoStartDate(e.target.value)}
                InputLabelProps={{ shrink: true }}
                className="w-36"
              />
              <TextField
                size="small"
                type="date"
                label="Custom To"
                value={demoEndDate}
                onChange={(e) => setDemoEndDate(e.target.value)}
                InputLabelProps={{ shrink: true }}
                className="w-36"
              />
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button size="small" variant="outlined" startIcon={<DownloadIcon />} onClick={handleDownloadTemplate}>
              CSV Template
            </Button>
            <Button size="small" variant="outlined" startIcon={<DatasetIcon />} onClick={handleDownloadDemoDataset}>
              Generate Demo CSV
            </Button>
            <Button
              size="small"
              variant="contained"
              color="secondary"
              disabled={executing}
              startIcon={<DatasetIcon />}
              onClick={handleImportDemoDirect}
            >
              Import Demo Now
            </Button>
          </div>
          {lastDemoBatch?.batchId && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
              <Chip size="small" color="primary" variant="outlined" label={`Batch ID: ${lastDemoBatch.batchId}`} />
              {lastDemoBatch.rowCount != null && (
                <span className="text-gray-500 dark:text-slate-400">
                  {lastDemoBatch.rowCount} rows{lastDemoBatch.startDate ? ` · ${lastDemoBatch.startDate} to ${lastDemoBatch.endDate}` : ''}
                </span>
              )}
            </div>
          )}
          <p className="text-xs text-gray-500 dark:text-slate-400 mt-2">
            Flexible parser accepts any column naming/order, mixed dates, currency formatting, and auto-creates missing products/categories.
          </p>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
            <p className="text-sm font-semibold text-gray-700 dark:text-slate-300">2. Upload CSV/Excel File or Paste URL</p>
            <ToggleButtonGroup
              size="small"
              exclusive
              value={importMode}
              onChange={(_e, mode) => {
                if (!mode) return;
                setImportMode(mode);
                setPreview(null);
                setColumnMapping({});
              }}
            >
              <ToggleButton value="file" className="!text-xs !py-0.5">
                <UploadFileIcon sx={{ fontSize: 15, mr: 0.5 }} /> File
              </ToggleButton>
              <ToggleButton value="url" className="!text-xs !py-0.5">
                <LinkIcon sx={{ fontSize: 15, mr: 0.5 }} /> URL
              </ToggleButton>
            </ToggleButtonGroup>
          </div>

          {activeType === 'INVENTORY' && (
            <div className="mb-2.5 flex items-center gap-2 flex-wrap">
              <span className="text-xs font-medium text-gray-600 dark:text-slate-300">Stock Update Mode:</span>
              <ToggleButtonGroup
                size="small"
                exclusive
                value={inventoryMode}
                onChange={(_e, val) => {
                  if (val) setInventoryMode(val);
                }}
              >
                <ToggleButton value="add" className="!text-xs !py-0.5">
                  Add to Existing Stock (Restock)
                </ToggleButton>
                <ToggleButton value="set" className="!text-xs !py-0.5">
                  Replace Stock Count
                </ToggleButton>
              </ToggleButtonGroup>
            </div>
          )}

          <div className="flex items-center gap-2 flex-wrap">
            {importMode === 'file' ? (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  hidden
                  accept=".csv,.xlsx,.xls"
                  onChange={handleFileChange}
                />
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<UploadFileIcon />}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {file ? file.name : 'Choose CSV / Excel File'}
                </Button>
              </>
            ) : (
              <TextField
                size="small"
                placeholder="https://example.com/data.csv"
                value={fileUrl}
                onChange={(e) => {
                  setFileUrl(e.target.value);
                  setPreview(null);
                }}
                className="min-w-[220px] flex-1"
              />
            )}
            <Button
              size="small"
              variant="contained"
              disabled={!hasSource || previewLoading}
              onClick={() => runPreview({})}
            >
              {previewLoading ? <CircularProgress size={18} color="inherit" /> : 'Preview & Map Columns'}
            </Button>
            {hasSource && !preview && (
              <Button
                size="small"
                variant="contained"
                color="success"
                disabled={executing}
                onClick={handleExecute}
              >
                Quick Import
              </Button>
            )}
          </div>
          <p className="text-xs text-gray-500 dark:text-slate-400 mt-2">
            All duplicate rows are accepted (merged/auto-suffixed cleanly — never skipped). Bad rows are isolated with row numbers and reasons.
          </p>
        </div>
      </div>

      {preview && (
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-5">
          <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
            <div>
              <p className="text-sm font-semibold text-gray-700 dark:text-slate-300">
                Preview: {preview.fileName} ({preview.format})
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {preview.mappingSummary?.fieldMappings?.length > 0 && (
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={<TuneIcon />}
                  onClick={() => setShowMapper((v) => !v)}
                >
                  {showMapper ? 'Hide Column Mapper' : 'Adjust Column Mapping'}
                </Button>
              )}
              <Button
                size="small"
                variant="contained"
                color="success"
                disabled={executing || preview.missingColumns.length > 0 || importableCount === 0}
                onClick={handleExecute}
              >
                {executing ? <CircularProgress size={18} color="inherit" /> : `Confirm Import (${importableCount} Row(s))`}
              </Button>
            </div>
          </div>

          {preview.missingColumns.length > 0 && (
            <Alert severity="error" sx={{ mb: 2 }}>
              Missing required column(s): {preview.missingColumns.join(', ')}
            </Alert>
          )}

          <div className="flex flex-wrap gap-2 mb-4">
            <Chip size="small" label={`Total rows: ${preview.totalRows}`} />
            <Chip size="small" color="success" label={`Valid: ${preview.validRows}`} />
            <Chip
              size="small"
              color="info"
              variant="outlined"
              label={`Duplicates Accepted: ${preview.duplicatesAccepted ?? preview.duplicateRows ?? 0}`}
            />
            {preview.autoCreatedCount > 0 && (
              <Chip
                size="small"
                color="secondary"
                variant="outlined"
                label={`Auto-Created Entities: ${preview.autoCreatedCount}`}
              />
            )}
            <Chip size="small" color="error" label={`Errors: ${preview.invalidRows}`} />
          </div>

          <Collapse in={showMapper}>
            {preview.mappingSummary?.fieldMappings && (
              <div className="mb-4 p-4 rounded-xl border border-primary-200 dark:border-slate-600 bg-primary-50/40 dark:bg-slate-900/60">
                <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
                  <p className="text-xs font-semibold text-gray-700 dark:text-slate-200">
                    Manual Column Mapping Override — match your spreadsheet headers to RETAILQ fields:
                  </p>
                  <Button
                    size="small"
                    variant="contained"
                    startIcon={<RefreshIcon />}
                    disabled={previewLoading}
                    onClick={() => runPreview(columnMapping)}
                  >
                    Apply &amp; Re-Preview
                  </Button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                  {preview.mappingSummary.fieldMappings.map((fm) => (
                    <TextField
                      key={fm.field}
                      select
                      size="small"
                      label={`${fm.label}${fm.required ? ' *' : ''}`}
                      value={columnMapping[fm.field] || '__IGNORE__'}
                      onChange={(e) =>
                        setColumnMapping((prev) => ({ ...prev, [fm.field]: e.target.value }))
                      }
                    >
                      <MenuItem value="__IGNORE__">— Not Mapped / Auto-default —</MenuItem>
                      {(preview.mappingSummary.detectedColumns || []).map((hdr) => (
                        <MenuItem key={hdr} value={hdr}>
                          {hdr}
                        </MenuItem>
                      ))}
                    </TextField>
                  ))}
                </div>
              </div>
            )}
          </Collapse>

          {preview.mappingSummary && (
            <div className="mb-4 p-3.5 rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50/70 dark:bg-slate-900/50 space-y-2 text-xs">
              {preview.mappingSummary.recognizedFields?.length > 0 && (
                <div>
                  <span className="font-semibold text-gray-700 dark:text-slate-200 mr-2">Mapped Columns:</span>
                  <span className="inline-flex flex-wrap gap-1.5 mt-1">
                    {preview.mappingSummary.recognizedFields.map((m) => (
                      <Chip
                        key={m.field}
                        size="small"
                        color="success"
                        variant="outlined"
                        label={`${m.sourceColumn} → ${m.label}`}
                        className="!h-5 !text-[11px]"
                      />
                    ))}
                  </span>
                </div>
              )}
              {preview.mappingSummary.missingOptionalFields?.length > 0 && (
                <div>
                  <span className="font-semibold text-gray-700 dark:text-slate-200 mr-2">Defaults Applied:</span>
                  <span className="inline-flex flex-wrap gap-1.5 mt-1">
                    {preview.mappingSummary.missingOptionalFields.map((d) => (
                      <Chip
                        key={d.field}
                        size="small"
                        color="info"
                        variant="outlined"
                        label={`${d.label}: ${d.defaultValue}`}
                        className="!h-5 !text-[11px]"
                      />
                    ))}
                  </span>
                </div>
              )}
            </div>
          )}

          {preview.saleGroupsSummary && (
            <div className="mb-4">
              <div className="flex flex-wrap gap-3 mb-3">
                <Chip size="small" color="primary" variant="outlined" label={`Transactions: ${preview.saleGroupsSummary.totalInvoices}`} />
                <Chip size="small" color="success" label={`Valid invoices: ${preview.saleGroupsSummary.validInvoices}`} />
                <Chip size="small" color="error" label={`Invalid invoices: ${preview.saleGroupsSummary.invalidInvoices}`} />
              </div>
              <div className="overflow-x-auto border border-gray-200 dark:border-slate-700 rounded-lg mb-3">
                <Table size="small">
                  <TableHead>
                    <TableRow className="bg-gray-50 dark:bg-slate-700/40">
                      <TableCell className="!font-semibold">Invoice</TableCell>
                      <TableCell className="!font-semibold">Status</TableCell>
                      <TableCell className="!font-semibold">Lines</TableCell>
                      <TableCell className="!font-semibold">Date</TableCell>
                      <TableCell className="!font-semibold">Issues</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {preview.saleGroupsSummary.sampleInvoices.slice(0, 10).map((invoice, index) => (
                      <TableRow key={`${invoice.invoiceNumber}-${index}`} hover>
                        <TableCell className="whitespace-nowrap">{invoice.invoiceNumber}</TableCell>
                        <TableCell>
                          {invoice.isValid ? (
                            <Chip size="small" color="success" icon={<CheckCircleIcon />} label="Valid" />
                          ) : (
                            <Chip size="small" color="error" icon={<ErrorIcon />} label="Invalid" />
                          )}
                        </TableCell>
                        <TableCell>{invoice.lineItems}</TableCell>
                        <TableCell className="whitespace-nowrap">{invoice.saleDate || '—'}</TableCell>
                        <TableCell className="text-xs text-red-500 max-w-md">
                          {(invoice.errors || []).join('; ')}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}

          <p className="text-xs text-gray-400 mb-2">
            Showing {Math.min(20, preview.sample.length)} of {preview.totalRows} rows
          </p>
          <div className="overflow-x-auto border border-gray-200 dark:border-slate-700 rounded-lg">
            <Table size="small">
              <TableHead>
                <TableRow className="bg-gray-50 dark:bg-slate-700/40">
                  <TableCell className="!font-semibold">#</TableCell>
                  <TableCell className="!font-semibold">Status</TableCell>
                  {preview.columns.map((col) => (
                    <TableCell key={col} className="!font-semibold whitespace-nowrap">
                      {col}
                    </TableCell>
                  ))}
                  <TableCell className="!font-semibold">Notes / Issues</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {preview.sample.slice(0, 20).map((row) => (
                  <TableRow key={row.rowNumber} hover>
                    <TableCell>{row.rowNumber}</TableCell>
                    <TableCell>
                      {!row.isValid ? (
                        <Chip size="small" color="error" icon={<ErrorIcon />} label="Invalid" />
                      ) : row.isDuplicate ? (
                        <Chip size="small" color="info" label="Dup (Accepted)" />
                      ) : row.willAutoCreate ? (
                        <Chip size="small" color="secondary" label="Auto-Create" />
                      ) : (
                        <Chip size="small" color="success" icon={<CheckCircleIcon />} label="Valid" />
                      )}
                    </TableCell>
                    {preview.columns.map((col) => (
                      <TableCell key={col} className="whitespace-nowrap text-sm">
                        {row.data[col] || <span className="text-gray-300">—</span>}
                      </TableCell>
                    ))}
                    <TableCell className={`text-xs max-w-xs ${row.errors.length ? 'text-red-500' : 'text-sky-600 dark:text-sky-400'}`}>
                      {row.errors.length ? row.errors.join('; ') : row.duplicateReason ? `${row.duplicateReason} (will accept)` : row.willAutoCreate ? 'Will auto-create missing entity' : '—'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {currentLog && (
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-5">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-gray-700 dark:text-slate-300">
              <span>Import Progress —</span>
              <Chip size="small" color={StatusChipColor(currentLog.status)} label={currentLog.status} />
            </div>
            <span className="text-xs text-gray-400">
              {currentLog.processedRows} / {currentLog.totalRows || '?'} processed
            </span>
          </div>
          <LinearProgress
            variant={currentLog.totalRows ? 'determinate' : 'indeterminate'}
            value={progressPercent}
            sx={{ height: 8, borderRadius: 4, mb: 2 }}
          />
          <div className="flex flex-wrap gap-4 text-sm">
            <span className="text-green-600 font-medium">Imported: {currentLog.importedRows}</span>
            {logSummary.autoCreatedCount > 0 && (
              <span className="text-purple-600 font-medium">Auto-Created: {logSummary.autoCreatedCount}</span>
            )}
            {logSummary.duplicatesAccepted > 0 && (
              <span className="text-sky-600 font-medium">Duplicates Accepted: {logSummary.duplicatesAccepted}</span>
            )}
            <span className="text-red-600 font-medium">Errors: {currentLog.failedRows}</span>
          </div>
          {currentLog.errorLog?.samples?.length > 0 && (
            <Alert severity="warning" sx={{ mt: 2 }}>
              <p className="font-medium mb-1">
                {currentLog.errorLog.samples.length} row error(s):
              </p>
              <ul className="list-disc pl-4 text-xs space-y-0.5 max-h-32 overflow-y-auto">
                {currentLog.errorLog.samples.slice(0, 15).map((s, idx) => (
                  <li key={idx}>
                    {s.error
                      ? `${s.invoiceNumber || 'Invoice'}: ${s.error}`
                      : `Row ${s.rowNumber}: ${(s.errors || []).join(', ')}`}
                  </li>
                ))}
              </ul>
            </Alert>
          )}
        </div>
      )}
    </div>
  );
}

const DEFAULT_TITLES = {
  SALES: 'Import Sales CSV / Excel',
  PRODUCTS: 'Import Products CSV / Excel',
  INVENTORY: 'Import / Restock Inventory CSV / Excel',
  CUSTOMERS: 'Import Customers CSV / Excel',
};

function CsvImportModal({ open, onClose, type, title, onCompleted }) {
  return (
    <Modal open={open} onClose={onClose} title={title || DEFAULT_TITLES[type] || 'Import CSV / Excel'} maxWidth="lg">
      {open && <ImportWorkflowPanel key={type} activeType={type} onCompleted={onCompleted} />}
    </Modal>
  );
}

export default CsvImportModal;
