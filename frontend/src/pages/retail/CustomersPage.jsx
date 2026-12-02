/**
 * RETAILQ - Customers Management Page
 */
import { useState } from 'react';
import { Button, Chip } from '@mui/material';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import ResourcePage from '../../components/common/ResourcePage.jsx';
import CsvImportModal from '../../components/imports/CsvImportModal.jsx';
import { customersApi } from '../../api/retail.api';
import useAuth from '../../hooks/useAuth';
import { formatDate } from '../../utils/retailConstants';

const baseConfig = {
  title: 'Customers',
  description: 'Manage customer records and loyalty points.',
  resource: 'customers',
  entityLabel: 'Customer',
  api: customersApi,
  defaultSortBy: 'fullName',
  emptyValues: { fullName: '', email: '', phone: '', address: '', loyaltyPoints: 0, isActive: true },
  columns: [
    { key: 'fullName', label: 'Name', sortable: true },
    { key: 'email', label: 'Email' },
    { key: 'phone', label: 'Phone' },
    { key: 'loyaltyPoints', label: 'Loyalty Points', sortable: true },
    {
      key: 'isActive',
      label: 'Status',
      render: (row) => (
        <Chip size="small" label={row.isActive ? 'Active' : 'Inactive'} color={row.isActive ? 'success' : 'default'} />
      ),
      exportValue: (row) => (row.isActive ? 'Active' : 'Inactive'),
    },
    { key: 'createdAt', label: 'Joined', sortable: true, render: (row) => formatDate(row.createdAt) },
  ],
  formFields: [
    { name: 'fullName', label: 'Full Name', type: 'text', required: true, fullWidth: true },
    { name: 'email', label: 'Email', type: 'text' },
    { name: 'phone', label: 'Phone', type: 'text' },
    { name: 'address', label: 'Address', type: 'textarea', fullWidth: true },
    { name: 'loyaltyPoints', label: 'Loyalty Points', type: 'number', min: 0 },
    { name: 'isActive', label: 'Active', type: 'checkbox' },
  ],
  beforeSubmit: (values) => ({
    ...values,
    fullName: typeof values.fullName === 'string' ? values.fullName.trim() : values.fullName,
    email: typeof values.email === 'string' && values.email.trim() ? values.email.trim() : null,
    phone: typeof values.phone === 'string' && values.phone.trim() ? values.phone.trim() : null,
    address: typeof values.address === 'string' && values.address.trim() ? values.address.trim() : null,
    loyaltyPoints: Number(values.loyaltyPoints || 0),
  }),
};

function CustomersPage() {
  const { hasPermission } = useAuth();
  const canImport = hasPermission('imports:create');
  const [importOpen, setImportOpen] = useState(false);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  const config = {
    ...baseConfig,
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
        type="CUSTOMERS"
        onCompleted={() => setRefreshTrigger((n) => n + 1)}
      />
    </>
  );
}

export default CustomersPage;
