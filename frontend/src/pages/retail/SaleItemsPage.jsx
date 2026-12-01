/**
 * RETAILQ - Sale Items Page
 * Line items are normally created as part of a Sale (see SalesPage).
 * This page exists for ADMIN/MANAGER read access and manual
 * corrections (e.g. fixing a miskeyed quantity or price).
 */
import ResourcePage from '../../components/common/ResourcePage.jsx';
import { saleItemsApi, productsApi } from '../../api/retail.api';
import { formatCurrency, formatDateTime } from '../../utils/retailConstants';

const productLabel = (p) => `${p.name} (${p.sku})`;

function SaleItemsPage() {
  const config = {
    title: 'Sale Items',
    description: 'Individual line items across all sales — view or correct a miskeyed entry.',
    resource: 'sale-items',
    entityLabel: 'Sale Item',
    api: saleItemsApi,
    defaultSortBy: 'createdAt',
    emptyValues: { saleId: '', productId: '', quantity: 1, unitPrice: '', discount: 0 },
    columns: [
      { key: 'sale', label: 'Invoice #', render: (row) => row.sale?.invoiceNumber || '—' },
      { key: 'product', label: 'Product', render: (row) => row.product?.name || '—' },
      { key: 'quantity', label: 'Qty', sortable: true },
      { key: 'unitPrice', label: 'Unit Price', sortable: true, render: (row) => formatCurrency(row.unitPrice) },
      { key: 'discount', label: 'Discount', render: (row) => formatCurrency(row.discount) },
      { key: 'subtotal', label: 'Subtotal', sortable: true, render: (row) => formatCurrency(row.subtotal) },
      { key: 'createdAt', label: 'Date', render: (row) => formatDateTime(row.createdAt) },
    ],
    exportColumns: [
      { key: 'sale', label: 'Invoice #', exportValue: (row) => row.sale?.invoiceNumber || '—' },
      { key: 'sku', label: 'SKU', exportValue: (row) => row.product?.sku || '' },
      { key: 'product', label: 'Product', exportValue: (row) => row.product?.name || '—' },
      { key: 'quantity', label: 'Qty' },
      { key: 'unitPrice', label: 'Unit Price', exportValue: (row) => Number(row.unitPrice ?? 0) },
      { key: 'discount', label: 'Discount', exportValue: (row) => Number(row.discount ?? 0) },
      { key: 'subtotal', label: 'Subtotal', exportValue: (row) => Number(row.subtotal ?? 0) },
      { key: 'createdAt', label: 'Date', exportValue: (row) => formatDateTime(row.createdAt) },
    ],
    formFields: [
      { name: 'saleId', label: 'Sale ID', type: 'text', required: true, fullWidth: true, helperText: 'UUID of the parent sale' },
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
      { name: 'unitPrice', label: 'Unit Price', type: 'number', required: true, min: 0, step: '0.01' },
      { name: 'discount', label: 'Discount', type: 'number', min: 0, step: '0.01' },
    ],
    beforeSubmit: (values) => ({
      ...values,
      quantity: Number(values.quantity),
      unitPrice: Number(values.unitPrice),
      discount: values.discount ? Number(values.discount) : 0,
    }),
  };

  return <ResourcePage config={config} />;
}

export default SaleItemsPage;
