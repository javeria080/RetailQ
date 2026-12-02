/**
 * RETAILQ - Notifications Widget
 */
import { Link as RouterLink } from 'react-router-dom';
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
          <div className="flex items-center justify-between gap-2 text-xs text-gray-400 dark:text-slate-500 mt-0.5">
            <span>
              {formatDateTime(n.createdAt)}
              {n.actorName ? ` · ${n.actorName}` : ''}
            </span>
            {n.link && (
              <RouterLink to={n.link} className="text-primary-600 dark:text-primary-400 hover:underline font-medium">
                View →
              </RouterLink>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

export default NotificationsList;
