/**
 * RETAILQ - Reusable Data Table
 * Professional list view shared by every Core Retail Management page:
 * search box, sortable column headers, pagination footer, and a
 * per-row actions slot (edit/delete/etc). Purely presentational —
 * data fetching/pagination state lives in the parent (ResourcePage).
 *
 * The search box keeps its own text state so typing stays instant, and
 * only reports the query to the parent (which hits the API) after the
 * user pauses typing (see SEARCH_DEBOUNCE_MS) - one request per query,
 * not one per keystroke.
 *
 * columns = [{ key, label, sortable?, render?(row) }]
 */
import { useEffect, useRef, useState } from 'react';
import {
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
  TableContainer,
  TableSortLabel,
  TablePagination,
  Paper,
  TextField,
  InputAdornment,
  Skeleton,
  LinearProgress,
  Alert,
  Button,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import RefreshIcon from '@mui/icons-material/Refresh';
import useDebouncedValue from '../../hooks/useDebouncedValue';

function DataTable({
  columns,
  rows,
  loading,
  error = null,
  onRetry = null,
  searchable = true,
  search,
  onSearchChange,
  sortBy,
  sortOrder,
  onSortChange,
  page,
  limit,
  total,
  onPageChange,
  onLimitChange,
  actions,
  emptyLabel = 'No records found.',
  toolbarExtra,
}) {
  const [searchInput, setSearchInput] = useState(search || '');
  const debouncedSearch = useDebouncedValue(searchInput);
  const lastReported = useRef(search || '');

  // Report the query to the parent once typing pauses (skip if unchanged).
  useEffect(() => {
    if (debouncedSearch !== lastReported.current) {
      lastReported.current = debouncedSearch;
      onSearchChange(debouncedSearch);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  // If the parent changes the query itself (e.g. resets it), show that text.
  useEffect(() => {
    const incoming = search || '';
    if (incoming !== lastReported.current) {
      lastReported.current = incoming;
      setSearchInput(incoming);
    }
  }, [search]);

  const handleSort = (key) => {
    if (sortBy === key) {
      onSortChange(key, sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      onSortChange(key, 'asc');
    }
  };

  return (
    <Paper
      variant="outlined"
      className="!rounded-2xl overflow-hidden !border-gray-200 dark:!border-slate-700"
      sx={{ bgcolor: 'background.paper' }}
    >
      {(searchable || toolbarExtra) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 border-b border-gray-100 dark:border-slate-700">
          {searchable ? (
            <TextField
              size="small"
              placeholder="Search..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full sm:w-72"
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon fontSize="small" className="text-gray-400 dark:text-slate-500" />
                  </InputAdornment>
                ),
              }}
            />
          ) : (
            <div />
          )}
          {toolbarExtra && <div className="flex items-center gap-2 flex-wrap">{toolbarExtra}</div>}
        </div>
      )}

      {loading && rows.length > 0 && <LinearProgress sx={{ height: 2 }} />}

      <TableContainer sx={{ width: '100%', overflowX: 'auto' }}>
        <Table size="small">
          <TableHead>
            <TableRow className="bg-primary-50/50 dark:bg-slate-700/30">
              {columns.map((col) => (
                <TableCell
                  key={col.key}
                  className="!font-semibold !text-gray-700 dark:!text-slate-200 !border-gray-100 dark:!border-slate-700"
                >
                  {col.sortable ? (
                    <TableSortLabel
                      active={sortBy === col.key}
                      direction={sortBy === col.key ? sortOrder : 'asc'}
                      onClick={() => handleSort(col.key)}
                    >
                      {col.label}
                    </TableSortLabel>
                  ) : (
                    col.label
                  )}
                </TableCell>
              ))}
              {actions && (
                <TableCell align="right" className="!font-semibold !text-gray-700 dark:!text-slate-200 !border-gray-100 dark:!border-slate-700">
                  Actions
                </TableCell>
              )}
            </TableRow>
          </TableHead>
          <TableBody className={loading && rows.length > 0 ? 'opacity-60 transition-opacity' : ''}>
            {loading && rows.length === 0 ? (
              Array.from({ length: 5 }).map((_, idx) => (
                <TableRow key={`skeleton-${idx}`}>
                  {columns.map((col) => (
                    <TableCell key={col.key} className="!border-gray-100 dark:!border-slate-700">
                      <Skeleton variant="text" height={24} />
                    </TableCell>
                  ))}
                  {actions && (
                    <TableCell align="right" className="!border-gray-100 dark:!border-slate-700">
                      <Skeleton variant="rounded" width={56} height={24} sx={{ ml: 'auto' }} />
                    </TableCell>
                  )}
                </TableRow>
              ))
            ) : error ? (
              <TableRow>
                <TableCell colSpan={columns.length + (actions ? 1 : 0)} className="!py-6 !border-gray-100 dark:!border-slate-700">
                  <Alert
                    severity="error"
                    action={
                      onRetry ? (
                        <Button color="inherit" size="small" startIcon={<RefreshIcon />} onClick={onRetry}>
                          Retry
                        </Button>
                      ) : null
                    }
                  >
                    {error}
                  </Alert>
                </TableCell>
              </TableRow>
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={columns.length + (actions ? 1 : 0)}
                  align="center"
                  className="!py-10 !text-gray-500 dark:!text-slate-400 !border-gray-100 dark:!border-slate-700"
                >
                  {emptyLabel}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => (
                <TableRow key={row.id} hover className="dark:hover:!bg-slate-700/30">
                  {columns.map((col) => (
                    <TableCell key={col.key} className="!text-gray-700 dark:!text-slate-200 !border-gray-100 dark:!border-slate-700">
                      {col.render ? col.render(row) : row[col.key]}
                    </TableCell>
                  ))}
                  {actions && (
                    <TableCell align="right" className="!border-gray-100 dark:!border-slate-700">
                      <div className="flex justify-end gap-1">{actions(row)}</div>
                    </TableCell>
                  )}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>

      <TablePagination
        component="div"
        count={total}
        page={Math.max(page - 1, 0)}
        onPageChange={(e, newPage) => onPageChange(newPage + 1)}
        rowsPerPage={limit}
        onRowsPerPageChange={(e) => onLimitChange(Number(e.target.value))}
        rowsPerPageOptions={[10, 20, 50, 100]}
        className="dark:!text-slate-300"
      />
    </Paper>
  );
}

export default DataTable;
