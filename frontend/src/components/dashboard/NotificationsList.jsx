/**
 * RETAILQ - Notifications Widget
 */
import { Chip } from '@mui/material';
import { StatusChipColor, formatDateTime } from '../../utils/retailConstants';

function NotificationsList({ notifications }) {
  return (
    <ul className="divide-y divide-gray-50 dark:divide-slate-700/60">
      {notifications.map((n) => (
        <li key={n.id} className="py-2.5 text-sm">
          <div className="flex items-center justify-between gap-2">
            <p className="font-medium text-gray-700 dark:text-slate-200 truncate">{n.title}</p>
            <Chip size="small" color={StatusChipColor(n.type)} label={n.type} />
          </div>
          <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5 line-clamp-2">{n.message}</p>
          <p className="text-xs text-gray-400 dark:text-slate-500 mt-0.5">{formatDateTime(n.createdAt)}</p>
        </li>
      ))}
    </ul>
  );
}

export default NotificationsList;
