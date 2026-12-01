/**
 * RETAILQ - Suppliers Management Page
 */
import { Chip } from '@mui/material';
import ResourcePage from '../../components/common/ResourcePage.jsx';
import { suppliersApi } from '../../api/retail.api';
import { formatDate } from '../../utils/retailConstants';

const config = {
  title: 'Suppliers',
  description: 'Manage the vendors who supply your products.',
  resource: 'suppliers',
  entityLabel: 'Supplier',
  api: suppliersApi,
  defaultSortBy: 'name',
  emptyValues: { name: '', contactPerson: '', email: '', phone: '', address: '', isActive: true },
  columns: [
    { key: 'name', label: 'Supplier', sortable: true },
    { key: 'contactPerson', label: 'Contact Person' },
    { key: 'email', label: 'Email' },
    { key: 'phone', label: 'Phone' },
    { key: 'address', label: 'Address', skipExport: false, render: (row) => row.address || '—' },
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
  formFields: [
    { name: 'name', label: 'Supplier Name', type: 'text', required: true, fullWidth: true },
    { name: 'contactPerson', label: 'Contact Person', type: 'text' },
    { name: 'email', label: 'Email', type: 'text' },
    { name: 'phone', label: 'Phone', type: 'text' },
    { name: 'address', label: 'Address', type: 'textarea', fullWidth: true },
    { name: 'isActive', label: 'Active', type: 'checkbox' },
  ],
};

function SuppliersPage() {
  return <ResourcePage config={config} />;
}

export default SuppliersPage;
