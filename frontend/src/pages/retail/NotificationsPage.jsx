/**
 * RETAILQ - Notifications Page
 */
import { Link as RouterLink } from 'react-router-dom';
import { Chip, Link } from '@mui/material';
import ResourcePage from '../../components/common/ResourcePage.jsx';
import { notificationsApi } from '../../api/retail.api';
import useAuth from '../../hooks/useAuth';
import { NOTIFICATION_TYPE_OPTIONS, StatusChipColor, formatDateTime } from '../../utils/retailConstants';

function NotificationsPage() {
  const { user } = useAuth();

  const config = {
    title: 'Notifications',
    description: 'System alerts for low stock, completed sales, reports, inventory, and live cameras.',
    resource: 'notifications',
    entityLabel: 'Notification',
    api: notificationsApi,
    defaultSortBy: 'createdAt',
    emptyValues: { userId: user?.id || '', title: '', message: '', type: 'INFO', isRead: false },
    columns: [
      { key: 'title', label: 'Title', sortable: true },
      { key: 'message', label: 'Message' },
      { key: 'actorName', label: 'Actor', render: (row) => row.actorName || 'System' },
      {
        key: 'type',
        label: 'Type',
        render: (row) => <Chip size="small" label={row.type} color={StatusChipColor(row.type)} />,
      },
      {
        key: 'isRead',
        label: 'Status',
        render: (row) => <Chip size="small" label={row.isRead ? 'Read' : 'Unread'} color={row.isRead ? 'default' : 'warning'} />,
      },
      {
        key: 'link',
        label: 'Link',
        render: (row) =>
          row.link ? (
            <Link component={RouterLink} to={row.link} underline="hover" className="text-xs font-medium">
              Open
            </Link>
          ) : (
            '—'
          ),
      },
      { key: 'createdAt', label: 'Received', sortable: true, render: (row) => formatDateTime(row.createdAt) },
    ],
    formFields: [
      { name: 'userId', label: 'Recipient User ID', type: 'text', required: true, fullWidth: true, helperText: 'UUID of the recipient user' },
      { name: 'title', label: 'Title', type: 'text', required: true, fullWidth: true },
      { name: 'message', label: 'Message', type: 'textarea', required: true, fullWidth: true },
      { name: 'type', label: 'Type', type: 'select', options: NOTIFICATION_TYPE_OPTIONS },
      { name: 'isRead', label: 'Read', type: 'checkbox' },
    ],
  };

  return <ResourcePage config={config} />;
}

export default NotificationsPage;
