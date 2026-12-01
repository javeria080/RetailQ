/**
 * RETAILQ - Sales Import Center
 * Bulk-import Products, Customers, Inventory (restock), or Sales from
 * CSV/Excel files or remote URLs using flexible column mapping, plus
 * view history and roll back completed import batches.
 */
import { useCallback, useEffect, useState } from 'react';
import {
  Tabs,
  Tab,
  Button,
  Chip,
  Tooltip,
  IconButton,
} from '@mui/material';
import ReplayIcon from '@mui/icons-material/Replay';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import toast from 'react-hot-toast';
import DataTable from '../../components/common/DataTable.jsx';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import ExportMenuButton from '../../components/common/ExportMenuButton.jsx';
import { ImportWorkflowPanel } from '../../components/imports/CsvImportModal.jsx';
import importsApi from '../../api/imports.api';
import { fetchAllPages } from '../../utils/fetchAllPages';
import { IMPORT_TYPE_OPTIONS, StatusChipColor, formatDateTime } from '../../utils/retailConstants';

function ImportCenterPage() {
  const [activeType, setActiveType] = useState('PRODUCTS');
  const activeLabel = IMPORT_TYPE_OPTIONS.find((opt) => opt.value === activeType)?.label || 'Data';

  const [history, setHistory] = useState({ rows: [], total: 0, loading: true });
  const [historyParams, setHistoryParams] = useState({
    page: 1,
    limit: 10,
    sortBy: 'createdAt',
    sortOrder: 'desc',
  });

  const [rollbackTarget, setRollbackTarget] = useState(null);
  const [rollbackLoading, setRollbackLoading] = useState(false);

  const fetchHistory = useCallback(async () => {
    setHistory((h) => ({ ...h, loading: true }));
    try {
      const { data } = await importsApi.listLogs(historyParams);
      setHistory({ rows: data.data, total: data.meta.total, loading: false });
    } catch (_err) {
      toast.error('Failed to load import history');
      setHistory((h) => ({ ...h, loading: false }));
    }
  }, [historyParams]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  const handleRollback = async () => {
    if (!rollbackTarget) return;
    setRollbackLoading(true);
    try {
      const { data } = await importsApi.rollback(rollbackTarget.id);
      toast.success(`Rolled back ${data.data.rolledBack} record(s)`);
      setRollbackTarget(null);
      fetchHistory();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Rollback failed');
    } finally {
      setRollbackLoading(false);
    }
  };

  const historyColumns = [
    { key: 'type', label: 'Type', render: (r) => <Chip size="small" label={r.type} /> },
    { key: 'fileName', label: 'File', render: (r) => <span className="text-sm">{r.fileName}</span> },
    { key: 'format', label: 'Format' },
    {
      key: 'status',
      label: 'Status',
      render: (r) => <Chip size="small" color={StatusChipColor(r.status)} label={r.status} />,
    },
    {
      key: 'importedRows',
      label: 'Imported / Dup / Auto / Err',
      render: (r) => {
        const s = r.errorLog?.summary || {};
        return (
          <span className="text-sm">
            <span className="text-green-600 font-medium">{r.importedRows}</span>
            {' / '}
            <span className="text-sky-600 font-medium">{s.duplicatesAccepted || 0}</span>
            {' / '}
            <span className="text-purple-600 font-medium">{s.autoCreatedCount || 0}</span>
            {' / '}
            <span className="text-red-600 font-medium">{r.failedRows}</span>
          </span>
        );
      },
    },
    {
      key: 'createdAt',
      label: 'Started',
      sortable: true,
      render: (r) => formatDateTime(r.startedAt || r.createdAt),
    },
    { key: 'completedAt', label: 'Completed', render: (r) => formatDateTime(r.completedAt) },
  ];

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 dark:text-slate-100 mb-1">{activeLabel} Import Center</h1>
      <p className="text-gray-500 dark:text-slate-400 mb-6 max-w-3xl">
        Bulk-import Products, Customers, Inventory (restock), or Sales from CSV/Excel exports
        alongside the built-in POS. Preview and adjust column mapping, accept duplicates cleanly,
        and roll back completed batches.
      </p>

      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 mb-6">
        <Tabs
          value={activeType}
          onChange={(_e, value) => setActiveType(value)}
          variant="scrollable"
          scrollButtons="auto"
          className="px-2 border-b border-gray-200 dark:border-slate-700"
        >
          {IMPORT_TYPE_OPTIONS.map((opt) => (
            <Tab key={opt.value} value={opt.value} label={opt.label} />
          ))}
        </Tabs>

        <div className="p-4">
          <ImportWorkflowPanel key={activeType} activeType={activeType} onCompleted={fetchHistory} />
        </div>
      </div>

      <div className="mb-2">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-slate-100">Import History</h2>
        <p className="text-sm text-gray-500 dark:text-slate-400">
          Every import batch, with its outcome. Completed imports can be rolled back, which
          reverses newly created records (including restoring inventory for rolled-back Sales).
        </p>
      </div>

      <DataTable
        columns={historyColumns}
        rows={history.rows}
        loading={history.loading}
        search=""
        onSearchChange={() => {}}
        sortBy={historyParams.sortBy}
        sortOrder={historyParams.sortOrder}
        onSortChange={(sortBy, sortOrder) => setHistoryParams((p) => ({ ...p, sortBy, sortOrder, page: 1 }))}
        page={historyParams.page}
        limit={historyParams.limit}
        total={history.total}
        onPageChange={(page) => setHistoryParams((p) => ({ ...p, page }))}
        onLimitChange={(limit) => setHistoryParams((p) => ({ ...p, limit, page: 1 }))}
        emptyLabel="No imports have been run yet."
        toolbarExtra={
          <div className="flex items-center gap-2">
            <ExportMenuButton
              size="small"
              columns={[
                { key: 'type', label: 'Type' },
                { key: 'fileName', label: 'File' },
                { key: 'format', label: 'Format' },
                { key: 'status', label: 'Status' },
                { key: 'importedRows', label: 'Imported Rows' },
                { key: 'duplicatesAccepted', label: 'Duplicates Accepted', exportValue: (r) => r.errorLog?.summary?.duplicatesAccepted ?? 0 },
                { key: 'failedRows', label: 'Failed Rows' },
                { key: 'createdAt', label: 'Started', exportValue: (r) => formatDateTime(r.startedAt || r.createdAt) },
                { key: 'completedAt', label: 'Completed', exportValue: (r) => formatDateTime(r.completedAt) },
              ]}
              fetchRows={() => fetchAllPages(importsApi.listLogs, { sortBy: historyParams.sortBy, sortOrder: historyParams.sortOrder }, { maxPages: 25 })}
              fileName="import-history"
              sheetName="Import History"
              disabled={!history.rows.length}
            />
            <IconButton size="small" onClick={fetchHistory} title="Refresh">
              <ReplayIcon fontSize="small" />
            </IconButton>
          </div>
        }
        actions={(row) => (
          <>
            {row.errorLog?.samples?.length > 0 && (
              <Tooltip
                title={row.errorLog.samples
                  .slice(0, 5)
                  .map((s) =>
                    s.error ? `${s.invoiceNumber}: ${s.error}` : `Row ${s.rowNumber}: ${(s.errors || []).join(', ')}`
                  )
                  .join(' | ')}
              >
                <IconButton size="small">
                  <ContentCopyIcon fontSize="inherit" />
                </IconButton>
              </Tooltip>
            )}
            {row.status === 'COMPLETED' && (
              <Button size="small" color="error" onClick={() => setRollbackTarget(row)}>
                Rollback
              </Button>
            )}
          </>
        )}
      />

      <ConfirmDialog
        open={!!rollbackTarget}
        title="Roll back this import?"
        message={
          rollbackTarget
            ? `This will permanently delete the newly created record(s) from "${rollbackTarget.fileName}"` +
              (rollbackTarget.type === 'SALES' ? ' and restore the inventory those sales consumed.' : '.')
            : ''
        }
        confirmLabel="Roll Back"
        loading={rollbackLoading}
        onConfirm={handleRollback}
        onClose={() => setRollbackTarget(null)}
      />
    </div>
  );
}

export default ImportCenterPage;
