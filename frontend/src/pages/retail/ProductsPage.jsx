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
      },
      { key: 'createdAt', label: 'Created', sortable: true, render: (row) => formatDate(row.createdAt) },
    ],
    formFields: [
      { name: 'sku', label: 'SKU', type: 'text', required: true },
      { name: 'name', label: 'Product Name', type: 'text', required: true },
      { name: 'description', label: 'Description', type: 'textarea', fullWidth: true },
      { name: 'barcode', label: 'Barcode', type: 'text' },
      { name: 'unit', label: 'Unit', type: 'text', placeholder: 'pcs' },
      { name: 'costPrice', label: 'Cost Price', type: 'number', required: true, min: 0, step: '0.01' },
      { name: 'unitPrice', label: 'Selling Price', type: 'number', required: true, min: 0, step: '0.01' },
      { name: 'taxRate', label: 'Tax Rate (%)', type: 'number', min: 0, max: 100, step: '0.01' },
      { name: 'categoryId', label: 'Category', type: 'select', options: categoryOptions, placeholder: 'Uncategorized' },
      { name: 'supplierId', label: 'Supplier', type: 'select', options: supplierOptions, placeholder: 'No supplier' },
      { name: 'imageUrl', label: 'Image URL', type: 'text', fullWidth: true },
      { name: 'isActive', label: 'Active', type: 'checkbox' },
    ],
    beforeSubmit: (values) => ({
      ...values,
      categoryId: values.categoryId || null,
      supplierId: values.supplierId || null,
      costPrice: Number(values.costPrice),
      unitPrice: Number(values.unitPrice),
      taxRate: values.taxRate === '' ? 0 : Number(values.taxRate),
    }),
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
