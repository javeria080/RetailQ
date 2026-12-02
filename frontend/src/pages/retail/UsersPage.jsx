/**
 * RETAILQ - Users & Roles Management Page (Admin only)
 */
import { Chip } from '@mui/material';
import ResourcePage from '../../components/common/ResourcePage.jsx';
import { usersApi } from '../../api/retail.api';
import { StatusChipColor, formatDateTime } from '../../utils/retailConstants';

const ROLE_OPTIONS = [
  { value: 'ADMIN', label: 'Admin' },
  { value: 'MANAGER', label: 'Manager' },
  { value: 'CASHIER', label: 'Cashier' },
];

const USER_STATUS_OPTIONS = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'INACTIVE', label: 'Inactive' },
  { value: 'SUSPENDED', label: 'Suspended' },
];

const config = {
  title: 'Users & Roles',
  description: 'Manage system user accounts, assign roles (Admin, Manager, Cashier), and control account status.',
  resource: 'users',
  entityLabel: 'User',
  api: usersApi,
  defaultSortBy: 'createdAt',
  canDeleteRow: (row, currentUser) => row.id !== currentUser?.id,
  emptyValues: {
    fullName: '',
    email: '',
    phone: '',
    password: '',
    role: 'CASHIER',
    status: 'ACTIVE',
  },
  mapRowToForm: (row) => ({
    fullName: row.fullName || '',
    email: row.email || '',
    phone: row.phone || '',
    password: '',
    role: row.role || 'CASHIER',
    status: row.status || 'ACTIVE',
  }),
  columns: [
    { key: 'fullName', label: 'Full Name' },
    { key: 'email', label: 'Email' },
    { key: 'phone', label: 'Phone', render: (row) => row.phone || '—' },
    {
      key: 'role',
      label: 'Role',
      render: (row) => (
        <Chip
          size="small"
          label={row.role}
          color={row.role === 'ADMIN' ? 'secondary' : row.role === 'MANAGER' ? 'primary' : 'default'}
        />
      ),
      exportValue: (row) => row.role,
    },
    {
      key: 'status',
      label: 'Status',
      render: (row) => <Chip size="small" label={row.status} color={StatusChipColor(row.status)} />,
      exportValue: (row) => row.status,
    },
    { key: 'createdAt', label: 'Created', render: (row) => formatDateTime(row.createdAt) },
  ],
  formFields: [
    { name: 'fullName', label: 'Full Name', type: 'text', required: true, fullWidth: true },
    { name: 'email', label: 'Email', type: 'text', required: true, disabledInModes: ['edit'] },
    { name: 'phone', label: 'Phone', type: 'text' },
    {
      name: 'password',
      label: 'Password',
      type: 'password',
      required: (mode) => mode === 'create',
      hiddenInModes: ['edit'],
      helperText: '8+ characters, including 1 uppercase letter and 1 digit',
      fullWidth: true,
    },
    { name: 'role', label: 'Role', type: 'select', required: true, options: ROLE_OPTIONS },
    { name: 'status', label: 'Account Status', type: 'select', required: true, hiddenInModes: ['create'], options: USER_STATUS_OPTIONS },
  ],
  beforeSubmit: (values, mode) => {
    const cleanPhone = typeof values.phone === 'string' && values.phone.trim() ? values.phone.trim() : null;
    if (mode === 'edit') {
      return {
        fullName: typeof values.fullName === 'string' ? values.fullName.trim() : values.fullName,
        phone: cleanPhone,
        role: values.role,
        status: values.status,
      };
    }
    return {
      fullName: typeof values.fullName === 'string' ? values.fullName.trim() : values.fullName,
      email: typeof values.email === 'string' ? values.email.trim() : values.email,
      ...(cleanPhone ? { phone: cleanPhone } : {}),
      password: values.password,
      role: values.role,
    };
  },
};

function UsersPage() {
  return <ResourcePage config={config} />;
}

export default UsersPage;
