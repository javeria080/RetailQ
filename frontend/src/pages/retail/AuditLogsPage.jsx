/**
 * RETAILQ - Audit Log Page (ADMIN only)
 * Read-only view of the security audit trail the backend already records
 * (logins, password-reset requests and completions...). Searchable,
 * filterable by action and date range, sortable and paginated. There is
 * deliberately no create / edit / delete: an audit trail must not be
 * editable from the UI.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Chip, IconButton, MenuItem, TextField, Tooltip } from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import toast from 'react-hot-toast';
import DataTable from '../../components/common/DataTable.jsx';
import ExportMenuButton from '../../components/common/ExportMenuButton.jsx';
import { auditLogsApi } from '../../api/retail.api';
import { formatDateTime } from '../../utils/retailConstants';
import { fetchAllPages } from '../../utils/fetchAllPages';

// Actions the backend records (auth, users, sales voids/refunds, etc.). Free-text
// `search` also matches any other action string.
const ACTION_OPTIONS = [
  { value: '', label: 'All actions' },
  { value: 'LOGIN', label: 'Login' },
  { value: 'FORGOT_PASSWORD_REQUESTED', label: 'Forgot password requested' },
  { value: 'PASSWORD_RESET_COMPLETED', label: 'Password reset completed' },
  { value: 'USER_CREATED', label: 'User created' },
  { value: 'USER_UPDATED', label: 'User updated' },
  { value: 'SALE_VOIDED', label: 'Sale voided' },
  { value: 'SALE_REFUNDED', label: 'Sale refunded' },
];

const actionColor = (action) => {
  if (action.includes('RESET') || action.includes('PASSWORD')) return 'warning';
  if (action.includes('FAIL') || action.includes('DENIED')) return 'error';
  return 'default';
};

function AuditLogsPage() {
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ total: 0, page: 1, limit: 20 });
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState('desc');
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  // Only the most recent request may update the table.
  const latestRequest = useRef(0);

  const fetchRows = useCallback(async () => {
    latestRequest.current += 1;
    const requestId = latestRequest.current;
    setLoading(true);
    setFetchError(null);
    try {
      const { data } = await auditLogsApi.list({
        page,
        limit,
        search: search || undefined,
        sortBy,
        sortOrder,
        action: action || undefined,
        from: from || undefined,
        to: to || undefined,
      });
      if (requestId !== latestRequest.current) return;
      setRows(data.data || []);
      setMeta(data.meta || { total: 0, page: 1, limit });
    } catch (err) {
      if (requestId !== latestRequest.current) return;
      const msg = err.response?.data?.message || 'Failed to load audit logs';
      setFetchError(msg);
      toast.error(msg);
    } finally {
      if (requestId === latestRequest.current) setLoading(false);
    }
  }, [page, limit, search, sortBy, sortOrder, action, from, to]);

  useEffect(() => {
    fetchRows();
  }, [fetchRows]);

  const resetPage = (setter) => (e) => {
    setPage(1);
    setter(e.target.value);
  };

  const columns = [
    { key: 'createdAt', label: 'When', sortable: true, render: (row) => formatDateTime(row.createdAt) },
    {
      key: 'user',
      label: 'User',
      render: (row) =>
        row.user ? (
          <div>
            <p className="font-medium">{row.user.fullName}</p>
            <p className="text-xs text-gray-400">{row.user.email}</p>
          </div>
        ) : (
          <span className="text-gray-400">Unknown / not signed in</span>
        ),
    },
    {
      key: 'action',
      label: 'Action',
      sortable: true,
      render: (row) => <Chip size="small" label={row.action.replace(/_/g, ' ')} color={actionColor(row.action)} variant="outlined" />,
    },
    { key: 'entity', label: 'Entity', render: (row) => (row.entity ? `${row.entity}${row.entityId ? ` · ${row.entityId.slice(0, 8)}…` : ''}` : '—') },
    { key: 'ipAddress', label: 'IP address', render: (row) => row.ipAddress || '—' },
  ];

  const exportColumns = [
    { key: 'createdAt', label: 'When', exportValue: (r) => (r.createdAt ? new Date(r.createdAt).toISOString().slice(0, 19).replace('T', ' ') : '') },
    { key: 'userName', label: 'User', exportValue: (r) => r.user?.fullName || 'Unknown' },
    { key: 'userEmail', label: 'Email', exportValue: (r) => r.user?.email || '' },
    { key: 'action', label: 'Action' },
    { key: 'entity', label: 'Entity', exportValue: (r) => r.entity || '' },
    { key: 'entityId', label: 'Entity ID', exportValue: (r) => r.entityId || '' },
    { key: 'ipAddress', label: 'IP Address', exportValue: (r) => r.ipAddress || '' },
  ];

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-slate-100">Audit Log</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">
            Read-only record of security-relevant activity — sign-ins, user role changes, voids/refunds, and password resets. Visible to administrators only.
          </p>
        </div>
        <ExportMenuButton
          columns={exportColumns}
          fetchRows={() =>
            fetchAllPages(
              auditLogsApi.list,
              {
                search: search || undefined,
                sortBy,
                sortOrder,
                action: action || undefined,
                from: from || undefined,
                to: to || undefined,
              },
              { maxPages: 50 }
            )
          }
          fileName="audit-logs"
          sheetName="Audit Logs"
          size="small"
          disabled={!loading && !rows.length && meta.total === 0}
        />
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        loading={loading}
        error={fetchError}
        onRetry={fetchRows}
        search={search}
        onSearchChange={(v) => {
          setPage(1);
          setSearch(v);
        }}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={(by, order) => {
          setSortBy(by);
          setSortOrder(order);
        }}
        page={meta.page || page}
        limit={limit}
        total={meta.total || 0}
        onPageChange={setPage}
        onLimitChange={(v) => {
          setLimit(v);
          setPage(1);
        }}
        emptyLabel="No audit entries match these filters."
        toolbarExtra={
          <>
            <TextField select size="small" label="Action" value={action} onChange={resetPage(setAction)} className="w-56">
              {ACTION_OPTIONS.map((opt) => (
                <MenuItem key={opt.value || 'all'} value={opt.value}>
                  {opt.label}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              size="small"
              type="date"
              label="From"
              value={from}
              onChange={resetPage(setFrom)}
              InputLabelProps={{ shrink: true }}
            />
            <TextField
              size="small"
              type="date"
              label="To"
              value={to}
              onChange={resetPage(setTo)}
              InputLabelProps={{ shrink: true }}
            />
            <Tooltip title="Refresh">
              <IconButton size="small" onClick={fetchRows} aria-label="Refresh">
                <RefreshIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </>
        }
      />
    </div>
  );
}

export default AuditLogsPage;
