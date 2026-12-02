/**
 * RETAILQ - Products Management Page
 */
import { useState } from 'react';
import { Button, Chip } from '@mui/material';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import ResourcePage from '../../components/common/ResourcePage.jsx';
import CsvImportModal from '../../components/imports/CsvImportModal.jsx';
import { productsApi, categoriesApi, suppliersApi } from '../../api/retail.api';
import useAuth from '../../hooks/useAuth';
import useSelectOptions from '../../hooks/useSelectOptions';
import { formatCurrency, formatDate } from '../../utils/retailConstants';

function ProductsPage() {
  const { hasPermission } = useAuth();
  const canImport = hasPermission('imports:create');
  const [importOpen, setImportOpen] = useState(false);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const { options: categoryOptions } = useSelectOptions(categoriesApi.list);
  const { options: supplierOptions } = useSelectOptions(suppliersApi.list);

  const config = {
    title: 'Products',
    description: 'Manage your product catalog, pricing, and supplier/category assignment.',
    resource: 'products',
    entityLabel: 'Product',
    api: productsApi,
    defaultSortBy: 'name',
    emptyValues: {
      sku: '',
      name: '',
      description: '',
      barcode: '',
      imageUrl: '',
      unit: 'pcs',
      costPrice: '',
      unitPrice: '',
      taxRate: 0,
      categoryId: '',
      supplierId: '',
      isActive: true,
    },
    columns: [
      { key: 'sku', label: 'SKU', sortable: true },
      { key: 'name', label: 'Name', sortable: true },
      { key: 'category', label: 'Category', render: (row) => row.category?.name || '—' },
      { key: 'supplier', label: 'Supplier', render: (row) => row.supplier?.name || '—' },
      { key: 'costPrice', label: 'Cost', sortable: true, render: (row) => formatCurrency(row.costPrice) },
      { key: 'unitPrice', label: 'Price', sortable: true, render: (row) => formatCurrency(row.unitPrice) },
      {
        key: 'inventory',
        label: 'Stock',
        render: (row) => row.inventory?.quantity ?? '—',
      },
      {
        key: 'isActive',
        label: 'Status',
        render: (row) => (
          <Chip size="small" label={row.isActive ? 'Active' : 'Inactive'} color={row.isActive ? 'success' : 'default'} />
        ),
        exportValue: (row) => (row.isActive ? 'Active' : 'Inactive'),
      },
      { key: 'createdAt', label: 'Created', sortable: true, render: (row) => formatDate(row.createdAt) },
    ],
    exportColumns: [
      { key: 'sku', label: 'SKU' },
      { key: 'name', label: 'Name' },
      { key: 'category', label: 'Category', exportValue: (row) => row.category?.name || 'Uncategorized' },
      { key: 'supplier', label: 'Supplier', exportValue: (row) => row.supplier?.name || '—' },
      { key: 'barcode', label: 'Barcode' },
      { key: 'unit', label: 'Unit' },
      { key: 'costPrice', label: 'Cost Price', exportValue: (row) => Number(row.costPrice ?? 0) },
      { key: 'unitPrice', label: 'Selling Price', exportValue: (row) => Number(row.unitPrice ?? 0) },
      { key: 'taxRate', label: 'Tax Rate (%)', exportValue: (row) => Number(row.taxRate ?? 0) },
      { key: 'inventory', label: 'Stock', exportValue: (row) => row.inventory?.quantity ?? 0 },
      { key: 'isActive', label: 'Status', exportValue: (row) => (row.isActive ? 'Active' : 'Inactive') },
      { key: 'createdAt', label: 'Created', exportValue: (row) => formatDate(row.createdAt) },
    ],
    formFields: [
      {
        name: 'sku',
        label: 'SKU',
        type: 'text',
        required: false,
        placeholder: 'Leave empty to auto-generate',
        helperText: 'Optional — auto-generates a unique SKU (e.g. GRO-0001) if left blank',
      },
      { name: 'name', label: 'Product Name', type: 'text', required: true },
      { name: 'description', label: 'Description', type: 'textarea', fullWidth: true },
      { name: 'barcode', label: 'Barcode', type: 'text', placeholder: 'Optional' },
      { name: 'unit', label: 'Unit', type: 'text', placeholder: 'pcs' },
      { name: 'costPrice', label: 'Cost Price', type: 'number', required: true, min: 0, step: '0.01' },
      { name: 'unitPrice', label: 'Selling Price', type: 'number', required: true, min: 0, step: '0.01' },
      { name: 'taxRate', label: 'Tax Rate (%)', type: 'number', min: 0, max: 100, step: '0.01' },
      { name: 'categoryId', label: 'Category', type: 'select', options: categoryOptions, placeholder: 'Uncategorized' },
      { name: 'supplierId', label: 'Supplier', type: 'select', options: supplierOptions, placeholder: 'No supplier' },
      {
        name: 'imageUrl',
        label: 'Product Image (Link or Upload)',
        type: 'file-or-link',
        accept: '.png,.jpg,.jpeg,.webp,.gif,image/*',
        maxSizeMb: 10,
        placeholder: 'https://example.com/product.jpg',
        fullWidth: true,
        onUpload: async (file) => {
          const { data } = await productsApi.uploadImage(file);
          return data.data.imageUrl;
        },
      },
      { name: 'isActive', label: 'Active', type: 'checkbox' },
    ],
    getFormWarning: (values) => {
      if (values.unitPrice === '' || values.costPrice === '') return null;
      const selling = Number(values.unitPrice);
      const cost = Number(values.costPrice);
      if (!Number.isNaN(selling) && !Number.isNaN(cost) && selling < cost) {
        return `Selling price (${formatCurrency(selling)}) is lower than cost price (${formatCurrency(cost)}). Each unit sold will lose money.`;
      }
      return null;
    },
    beforeSubmit: (values) => {
      const skuTrimmed = typeof values.sku === 'string' ? values.sku.trim().toUpperCase() : '';
      return {
        ...values,
        sku: skuTrimmed || undefined,
        name: typeof values.name === 'string' ? values.name.trim() : values.name,
        description: typeof values.description === 'string' && values.description.trim() ? values.description.trim() : null,
        barcode: typeof values.barcode === 'string' && values.barcode.trim() ? values.barcode.trim() : null,
        unit: typeof values.unit === 'string' && values.unit.trim() ? values.unit.trim() : 'pcs',
        categoryId: values.categoryId || null,
        supplierId: values.supplierId || null,
        imageUrl: typeof values.imageUrl === 'string' && values.imageUrl.trim() ? values.imageUrl.trim() : null,
        costPrice: Number(values.costPrice),
        unitPrice: Number(values.unitPrice),
        taxRate: values.taxRate === '' || values.taxRate === undefined ? 0 : Number(values.taxRate),
      };
    },
    headerExtra: canImport
      ? () => (
          <Button variant="outlined" startIcon={<UploadFileIcon />} onClick={() => setImportOpen(true)}>
            Import CSV / Excel
          </Button>
        )
      : undefined,
  };

  return (
    <>
      <ResourcePage config={config} refreshTrigger={refreshTrigger} />
      <CsvImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        type="PRODUCTS"
        onCompleted={() => setRefreshTrigger((n) => n + 1)}
      />
    </>
  );
}

export default ProductsPage;
