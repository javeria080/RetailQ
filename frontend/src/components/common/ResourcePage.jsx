/**
 * RETAILQ - Generic Resource Management Page
 * Wires DataTable + Modal + DynamicForm + ConfirmDialog + a CRUD API
 * client into one reusable management page. Every Core Retail
 * Management page (Categories, Products, Suppliers, Sales, ...) is a
 * thin config file that renders <ResourcePage config={...} />, so the
 * list/search/sort/pagination/create/edit/delete behavior is
 * implemented exactly once.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import IconButton from '@mui/material/IconButton';
import toast from 'react-hot-toast';
import DataTable from './DataTable.jsx';
import Modal from './Modal.jsx';
import ConfirmDialog from './ConfirmDialog.jsx';
import DynamicForm from './DynamicForm.jsx';
import ExportMenuButton from './ExportMenuButton.jsx';
import useAuth from '../../hooks/useAuth';
import { fetchAllPages } from '../../utils/fetchAllPages';
import { subscribeDataChanged } from '../../utils/appEvents';

/**
 * @param {object} config
 * @param {string} config.title
 * @param {string} config.description
 * @param {string} config.resource - permission resource prefix, e.g. 'products'
 * @param {object} config.api - { list, get, create, update, remove }
 * @param {Array}  config.columns - DataTable columns
 * @param {Array}  config.formFields - DynamicForm fields
 * @param {object} [config.emptyValues] - default form values for "create"
 * @param {function} [config.mapRowToForm] - (row) => form values, for "edit"
 * @param {function} [config.beforeSubmit] - (values, mode) => payload
 * @param {function} [config.extraActions] - (row, helpers) => ReactNode, appended to default edit/delete
 * @param {function} [config.toolbarExtra] - () => ReactNode
 * @param {function} [config.headerExtra] - ({ refresh }) => ReactNode, rendered in the header next to (or instead of) the Add button
 * @param {boolean}  [config.hideCreateButton] - suppress the generic "Add" button (e.g. when creation only happens via a custom flow like video upload)
 * @param {number}   [config.pollIntervalMs] - if set, re-fetches the list on this interval (e.g. to reflect background processing status)
 * @param {string}   [config.entityLabel] - human label for dialogs, defaults to title
 */
function ResourcePage({ config, refreshTrigger = 0 }) {
  const { hasPermission, user } = useAuth();
  const entityLabel = config.entityLabel || config.title;

  const canCreate = hasPermission(`${config.resource}:create`);
  const canUpdate = hasPermission(`${config.resource}:update`);
  const canDelete = hasPermission(`${config.resource}:delete`);

  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ total: 0, page: 1, limit: 20 });
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(null);

  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [sortBy, setSortBy] = useState(config.defaultSortBy || 'createdAt');
  const [sortOrder, setSortOrder] = useState('desc');
  const [extraFilters, setExtraFilters] = useState({});

  const [modalOpen, setModalOpen] = useState(false);
  const [mode, setMode] = useState('create');
  const [formValues, setFormValues] = useState(config.emptyValues || {});
  const [formErrors, setFormErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [activeId, setActiveId] = useState(null);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Only the most recent list request may update the table, so a slow
  // earlier response (e.g. for a half-typed search) can't overwrite newer rows.
  const latestRequest = useRef(0);
  const submittingRef = useRef(false);

  const fetchRows = useCallback(async () => {
    latestRequest.current += 1;
    const requestId = latestRequest.current;
    setLoading(true);
    setFetchError(null);
    try {
      const { data } = await config.api.list({
        page,
        limit,
        search: search || undefined,
        sortBy,
        sortOrder,
        ...extraFilters,
      });
      if (requestId !== latestRequest.current) return;
      setRows(data.data || []);
      setMeta(data.meta || { total: 0, page: 1, limit });
    } catch (err) {
      if (requestId !== latestRequest.current) return;
      const msg = err.response?.data?.message || `Failed to load ${entityLabel.toLowerCase()}`;
      setFetchError(msg);
      toast.error(msg);
    } finally {
      if (requestId === latestRequest.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, limit, search, sortBy, sortOrder, JSON.stringify(extraFilters)]);

  useEffect(() => {
    fetchRows();
  }, [fetchRows, refreshTrigger]);

  useEffect(() => {
    const ignoreUrls = config.resource === 'notifications' ? [] : ['/notifications'];
    return subscribeDataChanged(() => fetchRows(), { ignoreUrls });
  }, [fetchRows, config.resource]);

  useEffect(() => {
    if (!config.pollIntervalMs) return undefined;
    const interval = setInterval(fetchRows, config.pollIntervalMs);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.pollIntervalMs, fetchRows]);

  const openCreate = () => {
    if (typeof config.onOpenCreate === 'function') {
      config.onOpenCreate({ refresh: fetchRows });
      return;
    }
    setMode('create');
    setFormValues(config.emptyValues || {});
    setFormErrors({});
    setActiveId(null);
    setModalOpen(true);
  };

  const openEdit = (row) => {
    if (typeof config.onOpenEdit === 'function') {
      config.onOpenEdit(row, { refresh: fetchRows });
      return;
    }
    setMode('edit');
    setFormValues(config.mapRowToForm ? config.mapRowToForm(row) : row);
    setFormErrors({});
    setActiveId(row.id);
    setModalOpen(true);
  };

  const handleFormChange = (name, value) => {
    setFormValues((prev) => ({ ...prev, [name]: value }));
    setFormErrors((prev) => {
      if (!prev[name]) return prev;
      const next = { ...prev };
      delete next[name];
      return next;
    });
  };

  const handleSubmit = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setFormErrors({});
    try {
      const payload = config.beforeSubmit ? config.beforeSubmit(formValues, mode, user) : formValues;
      if (mode === 'create') {
        await config.api.create(payload);
        toast.success(`${entityLabel} created successfully`);
      } else {
        await config.api.update(activeId, payload);
        toast.success(`${entityLabel} updated successfully`);
      }
      setModalOpen(false);
      fetchRows();
    } catch (err) {
      const apiErrors = err.response?.data?.errors;
      if (Array.isArray(apiErrors) && apiErrors.length) {
        const fieldErrors = {};
        apiErrors.forEach((e) => {
          if (e.field) fieldErrors[e.field] = e.message;
        });
        setFormErrors(fieldErrors);
      }
      toast.error(err.response?.data?.message || `Failed to save ${entityLabel.toLowerCase()}`);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const askDelete = (row) => {
    setActiveId(row.id);
    setConfirmOpen(true);
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await config.api.remove(activeId);
      toast.success(`${entityLabel} deleted successfully`);
      setConfirmOpen(false);
      fetchRows();
    } catch (err) {
      toast.error(err.response?.data?.message || `Failed to delete ${entityLabel.toLowerCase()}`);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-slate-100">{config.title}</h1>
          {config.description && <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">{config.description}</p>}
        </div>
        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0">
          {!config.hideExportButton && (
            <ExportMenuButton
              columns={config.exportColumns || config.columns}
              fetchRows={() =>
                fetchAllPages(
                  config.api.list,
                  {
                    search: search || undefined,
                    sortBy,
                    sortOrder,
                    ...extraFilters,
                  },
                  { maxPages: 50 }
                )
              }
              fileName={config.resource || config.title}
              sheetName={config.title}
              disabled={!loading && !rows.length && meta.total === 0}
            />
          )}
          {config.headerExtra && config.headerExtra({ refresh: fetchRows })}
          {canCreate && !config.hideCreateButton && (
            <Button variant="contained" className="whitespace-nowrap shrink-0" startIcon={<AddIcon />} onClick={openCreate}>
              Add {entityLabel}
            </Button>
          )}
        </div>
      </div>

      <DataTable
        columns={config.columns}
        rows={rows}
        loading={loading}
        error={fetchError}
        onRetry={fetchRows}
        searchable={config.searchable !== false}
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
        toolbarExtra={config.toolbarExtra ? config.toolbarExtra({ extraFilters, setExtraFilters, setPage }) : null}
        actions={
          canUpdate || canDelete || config.extraActions
            ? (row) => (
                <>
                  {config.extraActions && config.extraActions(row, { refresh: fetchRows })}
                  {canUpdate && (
                    <IconButton size="small" onClick={() => openEdit(row)} aria-label="Edit">
                      <EditOutlinedIcon fontSize="small" />
                    </IconButton>
                  )}
                  {canDelete && (!config.canDeleteRow || config.canDeleteRow(row, user)) && (
                    <IconButton size="small" color="error" onClick={() => askDelete(row)} aria-label="Delete">
                      <DeleteOutlineIcon fontSize="small" />
                    </IconButton>
                  )}
                </>
              )
            : null
        }
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={mode === 'create' ? `Add ${entityLabel}` : `Edit ${entityLabel}`}
        maxWidth={config.formWidth || 'sm'}
      >
        <DynamicForm
          fields={config.formFields}
          values={formValues}
          errors={formErrors}
          mode={mode}
          onChange={handleFormChange}
          onSubmit={handleSubmit}
          onCancel={() => setModalOpen(false)}
          loading={submitting}
          submitLabel={mode === 'create' ? 'Create' : 'Save Changes'}
          getFormWarning={config.getFormWarning}
        />
      </Modal>

      <ConfirmDialog
        open={confirmOpen}
        title={`Delete ${entityLabel}?`}
        message={`This will permanently delete this ${entityLabel.toLowerCase()}. This action cannot be undone.`}
        confirmLabel="Delete"
        loading={deleting}
        onConfirm={handleDelete}
        onClose={() => setConfirmOpen(false)}
      />
    </div>
  );
}

export default ResourcePage;
