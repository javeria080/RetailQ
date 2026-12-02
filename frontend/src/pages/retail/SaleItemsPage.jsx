/**
 * RETAILQ - Sale Items Page
 * Line items are normally created as part of a Sale (see SalesPage).
 * This page exists for ADMIN/MANAGER read access and manual
 * corrections (e.g. fixing a miskeyed quantity or price).
 */
import { Chip, MenuItem, TextField } from '@mui/material';
import ResourcePage from '../../components/common/ResourcePage.jsx';
import { saleItemsApi, salesApi, productsApi, categoriesApi } from '../../api/retail.api';
import useSelectOptions from '../../hooks/useSelectOptions';
import {
  PAYMENT_METHOD_OPTIONS,
  StatusChipColor,
  formatCurrency,
  formatDateTime,
  formatPaymentMethod,
} from '../../utils/retailConstants';

const productLabel = (p) => `${p.name} (${p.sku})`;
const saleLabel = (s) =>
  s?.invoiceNumber
    ? `${s.invoiceNumber} (${s.customerDisplay || s.customer?.fullName || 'Walk-in / Anonymous'})`
    : s?.id || '';

function SaleItemsPage() {
  const { options: categoryOptions } = useSelectOptions(categoriesApi.list);

  const config = {
    title: 'Sale Items',
    description:
      'Unified line-item view across all transactions — includes customer, payment method, cashier, and category metadata. Edits automatically update inventory and parent sale totals.',
    resource: 'sale-items',
    entityLabel: 'Sale Item',
    api: saleItemsApi,
    defaultSortBy: 'createdAt',
    emptyValues: { saleId: '', productId: '', quantity: 1, unitPrice: '', discount: 0 },
    columns: [
      { key: 'invoiceNumber', label: 'Invoice #', render: (row) => row.invoiceNumber || row.sale?.invoiceNumber || '—' },
      {
        key: 'customerDisplay',
        label: 'Customer',
        render: (row) =>
          row.customer?.fullName ? (
            row.customer.fullName
          ) : (
            <Chip size="small" variant="outlined" label="Walk-in / Anonymous" />
          ),
        exportValue: (row) => row.customerDisplay || row.customer?.fullName || 'Walk-in / Anonymous',
      },
      {
        key: 'paymentMethod',
        label: 'Payment',
        render: (row) => formatPaymentMethod(row.paymentMethod || row.sale?.paymentMethod),
      },
      {
        key: 'saleStatus',
        label: 'Sale Status',
        render: (row) => {
          const st = row.saleStatus || row.sale?.status || 'COMPLETED';
          return <Chip size="small" label={st} color={StatusChipColor(st)} />;
        },
      },
      { key: 'cashierName', label: 'Cashier', render: (row) => row.cashierName || row.cashier?.fullName || '—' },
      {
        key: 'product',
        label: 'Product',
        render: (row) => (
          <div>
            <div className="font-medium">{row.product?.name || '—'}</div>
            {row.product?.sku && <div className="text-xs text-gray-500 dark:text-slate-400">{row.product.sku}</div>}
          </div>
        ),
      },
      {
        key: 'productCategory',
        label: 'Category',
        render: (row) => row.productCategory || row.product?.category?.name || 'Uncategorized',
      },
      { key: 'quantity', label: 'Qty', sortable: true },
      { key: 'unitPrice', label: 'Unit Price', sortable: true, render: (row) => formatCurrency(row.unitPrice) },
      { key: 'discount', label: 'Discount', render: (row) => formatCurrency(row.discount) },
      { key: 'subtotal', label: 'Subtotal', sortable: true, render: (row) => formatCurrency(row.subtotal) },
      { key: 'createdAt', label: 'Date', sortable: true, render: (row) => formatDateTime(row.saleDate || row.createdAt) },
    ],
    exportColumns: [
      { key: 'invoiceNumber', label: 'Invoice #', exportValue: (row) => row.invoiceNumber || row.sale?.invoiceNumber || '—' },
      {
        key: 'saleDate',
        label: 'Date',
        exportValue: (row) => formatDateTime(row.saleDate || row.createdAt),
      },
      {
        key: 'customerDisplay',
        label: 'Customer',
        exportValue: (row) => row.customerDisplay || row.customer?.fullName || 'Walk-in / Anonymous',
      },
      {
        key: 'saleStatus',
        label: 'Sale Status',
        exportValue: (row) => row.saleStatus || row.sale?.status || 'COMPLETED',
      },
      {
        key: 'paymentMethod',
        label: 'Payment Method',
        exportValue: (row) => formatPaymentMethod(row.paymentMethod || row.sale?.paymentMethod),
      },
      { key: 'cashierName', label: 'Cashier', exportValue: (row) => row.cashierName || row.cashier?.fullName || '—' },
      { key: 'sku', label: 'SKU', exportValue: (row) => row.productSku || row.product?.sku || '' },
      { key: 'product', label: 'Product', exportValue: (row) => row.product?.name || '—' },
      {
        key: 'productCategory',
        label: 'Category',
        exportValue: (row) => row.productCategory || row.product?.category?.name || 'Uncategorized',
      },
      { key: 'quantity', label: 'Qty', exportValue: (row) => Number(row.quantity ?? 0) },
      { key: 'unitPrice', label: 'Unit Price', exportValue: (row) => Number(row.unitPrice ?? 0) },
      { key: 'discount', label: 'Discount', exportValue: (row) => Number(row.discount ?? 0) },
      { key: 'subtotal', label: 'Subtotal', exportValue: (row) => Number(row.subtotal ?? 0) },
    ],
    toolbarExtra: ({ extraFilters, setExtraFilters, setPage }) => (
      <>
        <TextField
          select
          size="small"
          label="Payment"
          value={extraFilters.paymentMethod || ''}
          onChange={(e) => {
            setPage(1);
            setExtraFilters((prev) => ({ ...prev, paymentMethod: e.target.value || undefined }));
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
          value={extraFilters.customerType || ''}
          onChange={(e) => {
            setPage(1);
            setExtraFilters((prev) => ({ ...prev, customerType: e.target.value || undefined }));
          }}
          className="w-40"
        >
          <MenuItem value="">All</MenuItem>
          <MenuItem value="registered">Registered</MenuItem>
          <MenuItem value="walkin">Walk-in / Anonymous</MenuItem>
        </TextField>
        <TextField
          select
          size="small"
          label="Category"
          value={extraFilters.categoryId || ''}
          onChange={(e) => {
            setPage(1);
            setExtraFilters((prev) => ({ ...prev, categoryId: e.target.value || undefined }));
          }}
          className="w-40"
        >
          <MenuItem value="">All</MenuItem>
          {categoryOptions.map((opt) => (
            <MenuItem key={opt.value} value={opt.value}>
              {opt.label}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          size="small"
          type="date"
          label="From"
          value={extraFilters.startDate || ''}
          onChange={(e) => {
            setPage(1);
            setExtraFilters((prev) => ({ ...prev, startDate: e.target.value || undefined }));
          }}
          InputLabelProps={{ shrink: true }}
          className="w-36"
        />
        <TextField
          size="small"
          type="date"
          label="To"
          value={extraFilters.endDate || ''}
          onChange={(e) => {
            setPage(1);
            setExtraFilters((prev) => ({ ...prev, endDate: e.target.value || undefined }));
          }}
          InputLabelProps={{ shrink: true }}
          className="w-36"
        />
      </>
    ),
    formFields: [
      {
        name: 'saleId',
        label: 'Parent Sale',
        type: 'autocomplete',
        required: (mode) => mode === 'create',
        disabledInModes: ['edit'],
        listFn: salesApi.list,
        getFn: salesApi.get,
        getOptionLabel: saleLabel,
        fullWidth: true,
        helperText: 'Search by invoice number (cannot change parent sale when editing)',
      },
      {
        name: 'productId',
        label: 'Product',
        type: 'autocomplete',
        required: true,
        listFn: productsApi.list,
        getFn: productsApi.get,
        getOptionLabel: productLabel,
        fullWidth: true,
      },
      { name: 'quantity', label: 'Quantity', type: 'number', required: true, min: 1 },
      {
        name: 'unitPrice',
        label: 'Unit Price',
        type: 'number',
        required: false,
        min: 0,
        step: '0.01',
        helperText: 'Leave empty on create to use catalog selling price',
      },
      { name: 'discount', label: 'Discount', type: 'number', min: 0, step: '0.01' },
    ],
    beforeSubmit: (values, mode) => {
      const base = {
        productId: values.productId,
        quantity: Number(values.quantity),
        ...(values.unitPrice !== '' && values.unitPrice !== undefined ? { unitPrice: Number(values.unitPrice) } : {}),
        discount: values.discount ? Number(values.discount) : 0,
      };
      return mode === 'create' ? { saleId: values.saleId, ...base } : base;
    },
  };

  return <ResourcePage config={config} />;
}

export default SaleItemsPage;
