/**
 * RETAILQ - Sales Management Page
 * Sales are more complex than a flat CRUD form (they have a nested
 * line-item builder and status-changing actions), so this page is
 * hand-built on top of the same reusable primitives (DataTable, Modal,
 * ConfirmDialog) rather than the generic ResourcePage.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Button,
  Chip,
  MenuItem,
  TextField,
  IconButton,
  CircularProgress,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import UndoIcon from '@mui/icons-material/Undo';
import ReplayIcon from '@mui/icons-material/Replay';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import toast from 'react-hot-toast';
import DataTable from '../../components/common/DataTable.jsx';
import Modal from '../../components/common/Modal.jsx';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import RemoteAutocomplete from '../../components/common/RemoteAutocomplete.jsx';
import CsvImportModal from '../../components/imports/CsvImportModal.jsx';
import ExportMenuButton from '../../components/common/ExportMenuButton.jsx';
import useAuth from '../../hooks/useAuth';
import { salesApi, customersApi, productsApi } from '../../api/retail.api';
import { fetchAllPages } from '../../utils/fetchAllPages';
import { PAYMENT_METHOD_OPTIONS, StatusChipColor, formatCurrency, formatDateTime, formatPaymentMethod } from '../../utils/retailConstants';
import { subscribeDataChanged } from '../../utils/appEvents';

function emptyLineItem() {
  return { productId: '', product: null, quantity: 1, unitPrice: '', discount: 0 };
}

function SalesPage() {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('sales:create');
  const canImport = hasPermission('imports:create');
  const canUpdate = hasPermission('sales:update');
  const canDelete = hasPermission('sales:delete');
  const [importOpen, setImportOpen] = useState(false);

  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({ total: 0, page: 1, limit: 20 });
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('');
  const [customerTypeFilter, setCustomerTypeFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState('desc');

  const [modalOpen, setModalOpen] = useState(false);
  const [viewModalOpen, setViewModalOpen] = useState(false);
  const [activeSale, setActiveSale] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const [customer, setCustomer] = useState(null);
  const [quickCustOpen, setQuickCustOpen] = useState(false);
  const [quickCustSaving, setQuickCustSaving] = useState(false);
  const [quickCustForm, setQuickCustForm] = useState({ fullName: '', phone: '', email: '' });
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [cashTendered, setCashTendered] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState([emptyLineItem()]);
  const [quickProducts, setQuickProducts] = useState([]);

  const [confirmState, setConfirmState] = useState(null); // { type: 'delete' | 'void' | 'refund', id }

  // Only the most recent list request may update the table (see ResourcePage).
  const latestRequest = useRef(0);
  const createSubmitRef = useRef(false);

  const fetchRows = useCallback(async () => {
    latestRequest.current += 1;
    const requestId = latestRequest.current;
    setLoading(true);
    setFetchError(null);
    try {
      const { data } = await salesApi.list({
        page,
        limit,
        search: search || undefined,
        status: statusFilter || undefined,
        paymentMethod: paymentFilter || undefined,
        customerType: customerTypeFilter || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        sortBy,
        sortOrder,
      });
      if (requestId !== latestRequest.current) return;
      setRows(data.data || []);
      setMeta(data.meta || { total: 0, page: 1, limit });
    } catch (err) {
      if (requestId !== latestRequest.current) return;
      const msg = err.response?.data?.message || 'Failed to load sales';
      setFetchError(msg);
      toast.error(msg);
    } finally {
      if (requestId === latestRequest.current) setLoading(false);
    }
  }, [page, limit, search, statusFilter, paymentFilter, customerTypeFilter, startDate, endDate, sortBy, sortOrder]);

  useEffect(() => {
    fetchRows();
  }, [fetchRows]);

  useEffect(() => {
    return subscribeDataChanged(() => fetchRows(), { ignoreUrls: ['/notifications'] });
  }, [fetchRows]);

  const openCreate = () => {
    setCustomer(null);
    setQuickCustOpen(false);
    setQuickCustForm({ fullName: '', phone: '', email: '' });
    setPaymentMethod('CASH');
    setCashTendered('');
    setNotes('');
    setItems([emptyLineItem()]);
    setModalOpen(true);
    productsApi
      .list({ limit: 8, isActive: true, sortBy: 'name', sortOrder: 'asc' })
      .then(({ data }) => setQuickProducts(data.data || []))
      .catch(() => {});
  };

  const handleQuickCreateCustomer = async () => {
    if (!quickCustForm.fullName.trim()) {
      toast.error('Customer full name is required');
      return;
    }
    setQuickCustSaving(true);
    try {
      const { data } = await customersApi.create({
        fullName: quickCustForm.fullName.trim(),
        phone: quickCustForm.phone.trim() || null,
        email: quickCustForm.email.trim() || null,
      });
      if (data?.data) {
        setCustomer(data.data);
        setQuickCustOpen(false);
        setQuickCustForm({ fullName: '', phone: '', email: '' });
        toast.success(`Customer '${data.data.fullName}' registered and selected`);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to register customer');
    } finally {
      setQuickCustSaving(false);
    }
  };

  const addQuickProduct = (prod) => {
    setItems((prev) => {
      const existingIdx = prev.findIndex((it) => it.productId === prod.id);
      if (existingIdx >= 0) {
        return prev.map((it, i) => (i === existingIdx ? { ...it, quantity: Number(it.quantity || 0) + 1 } : it));
      }
      if (prev.length === 1 && !prev[0].productId) {
        return [{ productId: prod.id, product: prod, quantity: 1, unitPrice: prod.unitPrice, discount: 0 }];
      }
      return [...prev, { productId: prod.id, product: prod, quantity: 1, unitPrice: prod.unitPrice, discount: 0 }];
    });
  };

  const updateItem = (index, patch) => {
    setItems((prev) => prev.map((it, i) => (i === index ? { ...it, ...patch } : it)));
  };

  const addItem = () => setItems((prev) => [...prev, emptyLineItem()]);
  const removeItem = (index) =>
    setItems((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== index)));

  const lineTotal = (item) => {
    const price = item.unitPrice !== '' ? Number(item.unitPrice) : item.product ? Number(item.product.unitPrice) : 0;
    return price * Number(item.quantity || 0) - Number(item.discount || 0);
  };

  // Tax is computed by the server from each product's configured tax rate;
  // this mirrors that rule so the cashier sees the same figure up front.
  const lineTax = (item) => lineTotal(item) * ((Number(item.product?.taxRate) || 0) / 100);

  const subtotal = items.reduce((sum, it) => sum + lineTotal(it), 0);
  const estimatedTax = items.reduce((sum, it) => sum + lineTax(it), 0);
  const grandTotal = subtotal + estimatedTax;
  const changeDue = paymentMethod === 'CASH' && cashTendered !== '' ? Number(cashTendered) - grandTotal : null;

  const handleCreate = async () => {
    if (createSubmitRef.current) return;
    const validItems = items.filter((it) => it.productId && Number(it.quantity) > 0);
    if (!validItems.length) {
      toast.error('Add at least one product line item');
      return;
    }

    const overStock = validItems.find((it) => {
      const avail = it.product?.inventory?.quantity;
      return typeof avail === 'number' && Number(it.quantity) > avail;
    });
    if (overStock) {
      toast.error(`Insufficient stock for ${overStock.product?.name} (available: ${overStock.product?.inventory?.quantity})`);
      return;
    }

    createSubmitRef.current = true;
    setSubmitting(true);
    try {
      const { data } = await salesApi.create({
        customerId: customer ? customer.id : null,
        paymentMethod,
        notes: notes.trim() || null,
        items: validItems.map((it) => ({
          productId: it.productId,
          quantity: Number(it.quantity),
          discount: it.discount ? Number(it.discount) : 0,
        })),
      });
      toast.success('Sale recorded successfully');
      setModalOpen(false);
      fetchRows();
      if (data?.data) {
        setActiveSale(data.data);
        setViewModalOpen(true);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to record sale');
    } finally {
      createSubmitRef.current = false;
      setSubmitting(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmState) return;
    setSubmitting(true);
    try {
      if (confirmState.type === 'delete') {
        await salesApi.remove(confirmState.id);
        toast.success('Sale deleted');
      } else if (confirmState.type === 'void') {
        await salesApi.void(confirmState.id);
        toast.success('Sale voided and inventory restored');
      } else if (confirmState.type === 'refund') {
        await salesApi.refund(confirmState.id);
        toast.success('Sale refunded and inventory restored');
      }
      setConfirmState(null);
      fetchRows();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Action failed');
    } finally {
      setSubmitting(false);
    }
  };

  const columns = [
    { key: 'invoiceNumber', label: 'Invoice #', sortable: true },
    {
      key: 'customer',
      label: 'Customer',
      render: (row) =>
        row.customer?.fullName ? (
          row.customer.fullName
        ) : (
          <Chip size="small" variant="outlined" label="Walk-in / Anonymous" />
        ),
    },
    { key: 'cashierName', label: 'Cashier', render: (row) => row.cashierName || row.cashier?.fullName || '—' },
    {
      key: 'items',
      label: 'Items',
      render: (row) => `${Array.isArray(row.items) ? row.items.length : 0} item(s)`,
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => <Chip size="small" label={row.status} color={StatusChipColor(row.status)} />,
    },
    {
      key: 'paymentMethod',
      label: 'Payment',
      render: (row) => formatPaymentMethod(row.paymentMethod),
      exportValue: (row) => formatPaymentMethod(row.paymentMethod),
    },
    { key: 'grandTotal', label: 'Total', sortable: true, render: (row) => formatCurrency(row.grandTotal) },
    { key: 'createdAt', label: 'Date', sortable: true, render: (row) => formatDateTime(row.createdAt) },
  ];

  const exportColumns = [
    { key: 'invoiceNumber', label: 'Invoice #' },
    { key: 'saleDate', label: 'Sale Date', exportValue: (row) => (row.saleDate || row.createdAt ? new Date(row.saleDate || row.createdAt).toISOString().slice(0, 19).replace('T', ' ') : '') },
    { key: 'customer', label: 'Customer', exportValue: (row) => row.customerDisplay || row.customer?.fullName || 'Walk-in / Anonymous' },
    { key: 'cashierName', label: 'Cashier', exportValue: (row) => row.cashierName || row.cashier?.fullName || '—' },
    { key: 'status', label: 'Status' },
    { key: 'paymentMethod', label: 'Payment Method', exportValue: (row) => formatPaymentMethod(row.paymentMethod) },
    { key: 'subtotal', label: 'Subtotal', exportValue: (row) => Number(row.subtotal ?? 0) },
    { key: 'taxTotal', label: 'Tax', exportValue: (row) => Number(row.taxTotal ?? 0) },
    { key: 'discount', label: 'Discount', exportValue: (row) => Number(row.discount ?? 0) },
    { key: 'grandTotal', label: 'Grand Total', exportValue: (row) => Number(row.grandTotal ?? 0) },
    {
      key: 'items',
      label: 'Line Items',
      exportValue: (row) =>
        Array.isArray(row.items)
          ? row.items
              .map((it) => `${it.product?.name || it.productId} (${it.product?.sku || ''}) [${it.productCategory || it.product?.category?.name || 'Uncategorized'}] x${it.quantity}`)
              .join('; ')
          : '',
    },
  ];

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-slate-100">Sales</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">Point-of-sale transactions and invoice history.</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <ExportMenuButton
            columns={exportColumns}
            fetchRows={() =>
              fetchAllPages(
                salesApi.list,
                {
                  search: search || undefined,
                  status: statusFilter || undefined,
                  paymentMethod: paymentFilter || undefined,
                  customerType: customerTypeFilter || undefined,
                  startDate: startDate || undefined,
                  endDate: endDate || undefined,
                  sortBy,
                  sortOrder,
                },
                { maxPages: 50 }
              )
            }
            fileName="sales"
            sheetName="Sales"
            disabled={!rows.length && meta.total === 0}
          />
          {canImport && (
            <Button variant="outlined" startIcon={<UploadFileIcon />} onClick={() => setImportOpen(true)}>
              Import CSV / Excel
            </Button>
          )}
          {canCreate && (
            <Button variant="contained" startIcon={<AddIcon />} onClick={openCreate}>
              New Sale
            </Button>
          )}
        </div>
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
        renderExpandedRow={(row) => (
          <div className="rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 p-3 space-y-2.5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div>
                <span className="text-gray-500 dark:text-slate-400">Cashier:</span>{' '}
                <span className="font-medium text-gray-800 dark:text-slate-100">{row.cashierName || row.cashier?.fullName || '—'}</span>
              </div>
              <div>
                <span className="text-gray-500 dark:text-slate-400">Customer:</span>{' '}
                <span className="font-medium text-gray-800 dark:text-slate-100">{row.customerDisplay || row.customer?.fullName || 'Walk-in / Anonymous'}</span>
              </div>
              <div>
                <span className="text-gray-500 dark:text-slate-400">Subtotal / Tax:</span>{' '}
                <span className="font-medium text-gray-800 dark:text-slate-100">
                  {formatCurrency(row.subtotal)} + {formatCurrency(row.taxTotal)}
                </span>
              </div>
              <div>
                <span className="text-gray-500 dark:text-slate-400">Sale Discount:</span>{' '}
                <span className="font-medium text-gray-800 dark:text-slate-100">{formatCurrency(row.discount)}</span>
              </div>
            </div>
            {row.notes && (
              <p className="text-xs text-gray-500 dark:text-slate-400">Notes: {row.notes}</p>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-gray-500 dark:text-slate-400 border-b border-gray-100 dark:border-slate-700">
                    <th className="py-1.5 pr-3">Product</th>
                    <th className="py-1.5 pr-3">SKU</th>
                    <th className="py-1.5 pr-3">Category</th>
                    <th className="py-1.5 pr-3">Qty</th>
                    <th className="py-1.5 pr-3">Unit Price</th>
                    <th className="py-1.5 pr-3">Discount</th>
                    <th className="py-1.5 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-slate-700/60">
                  {(row.items || []).map((item) => (
                    <tr key={item.id}>
                      <td className="py-1.5 pr-3 font-medium text-gray-800 dark:text-slate-200">{item.product?.name || 'Product'}</td>
                      <td className="py-1.5 pr-3 text-gray-500 dark:text-slate-400">{item.productSku || item.product?.sku || '—'}</td>
                      <td className="py-1.5 pr-3 text-gray-500 dark:text-slate-400">{item.productCategory || item.product?.category?.name || 'Uncategorized'}</td>
                      <td className="py-1.5 pr-3">{item.quantity}</td>
                      <td className="py-1.5 pr-3">{formatCurrency(item.unitPrice)}</td>
                      <td className="py-1.5 pr-3">{formatCurrency(item.discount)}</td>
                      <td className="py-1.5 text-right font-medium">{formatCurrency(item.subtotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        toolbarExtra={
          <>
            <TextField
              select
              size="small"
              label="Status"
              value={statusFilter}
              onChange={(e) => {
                setPage(1);
                setStatusFilter(e.target.value);
              }}
              className="w-36"
            >
              <MenuItem value="">All</MenuItem>
              <MenuItem value="COMPLETED">Completed</MenuItem>
              <MenuItem value="VOIDED">Voided</MenuItem>
              <MenuItem value="REFUNDED">Refunded</MenuItem>
            </TextField>
            <TextField
              select
              size="small"
              label="Payment"
              value={paymentFilter}
              onChange={(e) => {
                setPage(1);
                setPaymentFilter(e.target.value);
              }}
              className="w-36"
            >
              <MenuItem value="">All</MenuItem>
              {PAYMENT_METHOD_OPTIONS.map((opt) => (
                <MenuItem key={opt.value} value={opt.value}>
                  {opt.label}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              size="small"
              label="Customer Type"
              value={customerTypeFilter}
              onChange={(e) => {
                setPage(1);
                setCustomerTypeFilter(e.target.value);
              }}
              className="w-40"
            >
              <MenuItem value="">All</MenuItem>
              <MenuItem value="registered">Registered</MenuItem>
              <MenuItem value="walkin">Walk-in / Anonymous</MenuItem>
            </TextField>
            <TextField
              size="small"
              type="date"
              label="From"
              value={startDate}
              onChange={(e) => {
                setPage(1);
                setStartDate(e.target.value);
              }}
              InputLabelProps={{ shrink: true }}
              className="w-36"
            />
            <TextField
              size="small"
              type="date"
              label="To"
              value={endDate}
              onChange={(e) => {
                setPage(1);
                setEndDate(e.target.value);
              }}
              InputLabelProps={{ shrink: true }}
              className="w-36"
            />
          </>
        }
        actions={(row) => (
          <>
            <IconButton
              size="small"
              onClick={() => {
                setActiveSale(row);
                setViewModalOpen(true);
              }}
              aria-label="View"
            >
              <VisibilityOutlinedIcon fontSize="small" />
            </IconButton>
            {canUpdate && row.status === 'COMPLETED' && (
              <>
                <IconButton size="small" color="warning" onClick={() => setConfirmState({ type: 'void', id: row.id })} aria-label="Void">
                  <UndoIcon fontSize="small" />
                </IconButton>
                <IconButton size="small" color="info" onClick={() => setConfirmState({ type: 'refund', id: row.id })} aria-label="Refund">
                  <ReplayIcon fontSize="small" />
                </IconButton>
              </>
            )}
            {canDelete && row.status !== 'COMPLETED' && (
              <IconButton size="small" color="error" onClick={() => setConfirmState({ type: 'delete', id: row.id })} aria-label="Delete">
                <DeleteOutlineIcon fontSize="small" />
              </IconButton>
            )}
          </>
        )}
      />

      {/* Create Sale Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="New POS Checkout" maxWidth="md">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-3">
          <div>
            <RemoteAutocomplete
              listFn={customersApi.list}
              value={customer}
              onChange={setCustomer}
              getOptionLabel={(c) => c.fullName || ''}
              label="Customer (optional — leave empty for Walk-in)"
            />
            <div className="flex items-center justify-between mt-1">
              <span className="text-[11px] text-gray-500 dark:text-slate-400">
                {customer ? `Selected: ${customer.fullName}` : 'Will save as Walk-in / Anonymous'}
              </span>
              {hasPermission('customers:create') && (
                <Button
                  size="small"
                  onClick={() => setQuickCustOpen((prev) => !prev)}
                  className="!text-xs !py-0"
                >
                  {quickCustOpen ? 'Hide New Customer' : '+ Register Customer'}
                </Button>
              )}
            </div>
          </div>
          <TextField
            select
            label="Payment Method"
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value)}
          >
            {PAYMENT_METHOD_OPTIONS.map((opt) => (
              <MenuItem key={opt.value} value={opt.value}>
                {opt.label}
              </MenuItem>
            ))}
          </TextField>
        </div>

        {quickCustOpen && (
          <div className="mb-4 rounded-xl border border-primary-200 dark:border-slate-700 bg-primary-50/40 dark:bg-slate-900/50 p-3">
            <div className="text-xs font-semibold text-gray-700 dark:text-slate-200 mb-2">
              Quick Customer Registration
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <TextField
                size="small"
                required
                label="Full Name"
                value={quickCustForm.fullName}
                onChange={(e) => setQuickCustForm((p) => ({ ...p, fullName: e.target.value }))}
              />
              <TextField
                size="small"
                label="Phone (optional)"
                value={quickCustForm.phone}
                onChange={(e) => setQuickCustForm((p) => ({ ...p, phone: e.target.value }))}
              />
              <TextField
                size="small"
                label="Email (optional)"
                value={quickCustForm.email}
                onChange={(e) => setQuickCustForm((p) => ({ ...p, email: e.target.value }))}
              />
            </div>
            <div className="flex justify-end gap-2 mt-2">
              <Button size="small" color="inherit" onClick={() => setQuickCustOpen(false)} disabled={quickCustSaving}>
                Cancel
              </Button>
              <Button size="small" variant="contained" onClick={handleQuickCreateCustomer} disabled={quickCustSaving}>
                {quickCustSaving ? <CircularProgress size={14} color="inherit" /> : 'Save & Select'}
              </Button>
            </div>
          </div>
        )}

        {quickProducts.length > 0 && (
          <div className="mb-4">
            <p className="text-xs font-medium text-gray-500 dark:text-slate-400 mb-1.5">Quick-Pick Active Products</p>
            <div className="flex flex-wrap gap-1.5">
              {quickProducts.map((p) => (
                <Chip
                  key={p.id}
                  size="small"
                  clickable
                  variant="outlined"
                  label={`${p.name} · ${formatCurrency(p.unitPrice)} (${p.inventory?.quantity ?? 0} in stock)`}
                  disabled={(p.inventory?.quantity ?? 0) <= 0}
                  onClick={() => addQuickProduct(p)}
                />
              ))}
            </div>
          </div>
        )}

        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-gray-700 dark:text-slate-300">Line Items</h3>
          <Button size="small" startIcon={<AddIcon />} onClick={addItem}>
            Add Item
          </Button>
        </div>

        <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
          {items.map((item, index) => {
            const availStock = item.product?.inventory?.quantity;
            const exceedsStock = typeof availStock === 'number' && Number(item.quantity) > availStock;
            return (
              <div
                key={index}
                className="grid grid-cols-12 gap-2 items-center border border-gray-100 dark:border-slate-700 rounded-lg p-2.5"
              >
                <div className="col-span-12 sm:col-span-5">
                  <RemoteAutocomplete
                    size="small"
                    listFn={productsApi.list}
                    value={item.product}
                    onChange={(val) =>
                      updateItem(index, {
                        product: val,
                        productId: val?.id || '',
                        unitPrice: val ? val.unitPrice : '',
                      })
                    }
                    getOptionLabel={(p) => (p.name ? `${p.name} (${p.sku})` : '')}
                    label="Product"
                  />
                  {typeof availStock === 'number' && (
                    <p className={`text-[11px] mt-0.5 ${exceedsStock ? 'text-red-500 font-medium' : 'text-gray-400 dark:text-slate-400'}`}>
                      {exceedsStock && <WarningAmberIcon sx={{ fontSize: 12, mr: 0.4, verticalAlign: 'text-bottom' }} />}
                      Stock: {availStock} unit(s)
                    </p>
                  )}
                </div>
                <div className="col-span-4 sm:col-span-2">
                  <TextField
                    size="small"
                    type="number"
                    label="Qty"
                    fullWidth
                    value={item.quantity}
                    error={exceedsStock}
                    onChange={(e) => updateItem(index, { quantity: e.target.value })}
                    inputProps={{ min: 1 }}
                  />
                </div>
                <div className="col-span-4 sm:col-span-2">
                  <TextField
                    size="small"
                    type="number"
                    label="Price (DB)"
                    fullWidth
                    disabled
                    value={item.unitPrice}
                  />
                </div>
                <div className="col-span-3 sm:col-span-2">
                  <TextField
                    size="small"
                    type="number"
                    label="Discount"
                    fullWidth
                    value={item.discount}
                    onChange={(e) => updateItem(index, { discount: e.target.value })}
                    inputProps={{ min: 0, step: '0.01' }}
                  />
                </div>
                <div className="col-span-1 flex justify-end">
                  <IconButton
                    size="small"
                    color="error"
                    disabled={items.length <= 1}
                    onClick={() => removeItem(index)}
                    aria-label="Remove item"
                  >
                    <DeleteOutlineIcon fontSize="small" />
                  </IconButton>
                </div>
              </div>
            );
          })}
        </div>

        <TextField
          fullWidth
          margin="normal"
          label="Notes"
          multiline
          minRows={2}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />

        <div className="mt-4 pt-3 border-t border-gray-100 dark:border-slate-700 space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="text-gray-500 dark:text-slate-400">Subtotal</span>
            <span className="text-gray-700 dark:text-slate-200">{formatCurrency(subtotal)}</span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-gray-500 dark:text-slate-400">Estimated Tax (from product tax rates)</span>
            <span className="text-gray-700 dark:text-slate-200">{formatCurrency(estimatedTax)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm text-gray-500 dark:text-slate-400">Estimated Total</span>
            <span className="text-lg font-semibold text-gray-900 dark:text-slate-100">{formatCurrency(grandTotal)}</span>
          </div>
          {paymentMethod === 'CASH' && (
            <div className="pt-2 flex flex-wrap items-center justify-between gap-2 bg-gray-50 dark:bg-slate-900/50 rounded-lg p-3">
              <div className="flex items-center gap-2 flex-wrap">
                <TextField
                  size="small"
                  type="number"
                  label="Cash Tendered"
                  value={cashTendered}
                  onChange={(e) => setCashTendered(e.target.value)}
                  className="w-36"
                  inputProps={{ min: 0, step: '0.01' }}
                />
                <Button size="small" variant="outlined" onClick={() => setCashTendered(grandTotal.toFixed(2))}>
                  Exact
                </Button>
              </div>
              <div className="text-sm font-semibold">
                Change Due:{' '}
                <span className={changeDue !== null && changeDue < 0 ? 'text-red-500' : 'text-emerald-600 dark:text-emerald-400'}>
                  {changeDue === null ? '—' : formatCurrency(Math.max(0, changeDue))}
                  {changeDue !== null && changeDue < 0 ? ' (short)' : ''}
                </span>
              </div>
            </div>
          )}
          <p className="text-xs text-gray-500 dark:text-slate-400">
            Catalog prices &amp; final totals are enforced server-side with atomic stock deduction.
          </p>
        </div>

        <div className="flex justify-end gap-2 mt-4">
          <Button onClick={() => setModalOpen(false)} color="inherit" disabled={submitting}>
            Cancel
          </Button>
          <Button variant="contained" onClick={handleCreate} disabled={submitting}>
            {submitting ? <CircularProgress size={18} color="inherit" /> : 'Record Sale'}
          </Button>
        </div>
      </Modal>

      {/* View Sale Modal */}
      <Modal open={viewModalOpen} onClose={() => setViewModalOpen(false)} title={`Invoice ${activeSale?.invoiceNumber || ''}`} maxWidth="sm">
        {activeSale && (
          <div>
            <div className="grid grid-cols-2 gap-3 text-sm mb-4">
              <div>
                <span className="text-gray-500 dark:text-slate-400">Customer</span>
                <p className="font-medium">{activeSale.customerDisplay || activeSale.customer?.fullName || 'Walk-in / Anonymous'}</p>
              </div>
              <div>
                <span className="text-gray-500 dark:text-slate-400">Cashier</span>
                <p className="font-medium">{activeSale.cashierName || activeSale.cashier?.fullName || '—'}</p>
              </div>
              <div>
                <span className="text-gray-500 dark:text-slate-400">Status</span>
                <p className="font-medium">{activeSale.status}</p>
              </div>
              <div>
                <span className="text-gray-500 dark:text-slate-400">Payment Method</span>
                <p className="font-medium">{formatPaymentMethod(activeSale.paymentMethod)}</p>
              </div>
              <div className="col-span-2">
                <span className="text-gray-500 dark:text-slate-400">Date</span>
                <p className="font-medium">{formatDateTime(activeSale.saleDate || activeSale.createdAt)}</p>
              </div>
            </div>
            <div className="border border-gray-100 dark:border-slate-700 rounded-lg divide-y divide-gray-100 dark:divide-slate-700">
              {(activeSale.items || []).map((item) => (
                <div key={item.id} className="flex justify-between px-3 py-2 text-sm">
                  <span>
                    {item.product?.name || 'Product'} × {item.quantity}
                  </span>
                  <span>{formatCurrency(item.subtotal)}</span>
                </div>
              ))}
            </div>
            <div className="mt-3 space-y-1 text-sm">
              <div className="flex justify-between">
                <span className="text-gray-500 dark:text-slate-400">Subtotal</span>
                <span>{formatCurrency(activeSale.subtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500 dark:text-slate-400">Tax</span>
                <span>{formatCurrency(activeSale.taxTotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500 dark:text-slate-400">Discount</span>
                <span>-{formatCurrency(activeSale.discount)}</span>
              </div>
              <div className="flex justify-between text-base font-semibold pt-2 border-t border-gray-100 dark:border-slate-700">
                <span>Grand Total</span>
                <span>{formatCurrency(activeSale.grandTotal)}</span>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2 no-print">
              <Button variant="outlined" size="small" startIcon={<PrintOutlinedIcon />} onClick={() => window.print()}>
                Print Receipt
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!confirmState}
        title={
          confirmState?.type === 'delete'
            ? 'Delete this sale?'
            : confirmState?.type === 'void'
            ? 'Void this sale?'
            : 'Refund this sale?'
        }
        message={
          confirmState?.type === 'delete'
            ? 'This will permanently remove this sale record.'
            : 'This will restore the inventory consumed by this sale.'
        }
        confirmLabel={confirmState?.type === 'delete' ? 'Delete' : confirmState?.type === 'void' ? 'Void Sale' : 'Refund Sale'}
        danger={confirmState?.type !== 'refund'}
        loading={submitting}
        onConfirm={handleConfirmAction}
        onClose={() => setConfirmState(null)}
      />

      <CsvImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        type="SALES"
        onCompleted={fetchRows}
      />
    </div>
  );
}

export default SalesPage;
