/**
 * RETAILQ - Header Notifications Bell & Quick-Read Popover
 */
import { useCallback, useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Badge,
  Button,
  Chip,
  Divider,
  IconButton,
  Popover,
  Tooltip,
  CircularProgress,
} from '@mui/material';
import NotificationsNoneOutlinedIcon from '@mui/icons-material/NotificationsNoneOutlined';
import DoneAllIcon from '@mui/icons-material/DoneAll';
import useAuth from '../../hooks/useAuth';
import { notificationsApi } from '../../api/retail.api';
import { StatusChipColor, formatDateTime } from '../../utils/retailConstants';

function HeaderNotificationsMenu() {
  const { user, hasPermission } = useAuth();
  const canRead = hasPermission('notifications:read');
  const canUpdate = hasPermission('notifications:update');

  const [anchorEl, setAnchorEl] = useState(null);
  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);

  const loadNotifications = useCallback(async () => {
    if (!canRead || !user?.id) return;
    setLoading(true);
    try {
      const [listRes, unreadRes] = await Promise.all([
        notificationsApi.list({ userId: user.id, page: 1, limit: 6, sortBy: 'createdAt', sortOrder: 'desc' }),
        notificationsApi.list({ userId: user.id, isRead: false, page: 1, limit: 1 }),
      ]);
      setItems(listRes.data?.data || []);
      setUnreadCount(unreadRes.data?.meta?.total ?? (listRes.data?.data || []).filter((n) => !n.isRead).length);
    } catch {
      // Non-blocking header indicator
    } finally {
      setLoading(false);
    }
  }, [canRead, user?.id]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  if (!canRead) return null;

  const open = Boolean(anchorEl);

  const handleOpen = (e) => {
    setAnchorEl(e.currentTarget);
    loadNotifications();
  };

  const handleMarkRead = async (item) => {
    if (!canUpdate || item.isRead) return;
    try {
      await notificationsApi.update(item.id, { isRead: true });
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // Ignore transient error in popover
    }
  };

  return (
    <>
      <Tooltip title="Notifications">
        <IconButton
          onClick={handleOpen}
          size="small"
          aria-label="Open notifications"
          className="!text-gray-500 dark:!text-slate-400"
        >
          <Badge badgeContent={unreadCount} color="error" max={99}>
            <NotificationsNoneOutlinedIcon fontSize="small" />
          </Badge>
        </IconButton>
      </Tooltip>

      <Popover
        open={open}
        anchorEl={anchorEl}
        onClose={() => setAnchorEl(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{
          paper: {
            className: 'w-80 sm:w-96 !rounded-2xl border border-gray-200 dark:border-slate-700',
          },
        }}
      >
        <div className="px-4 py-3 flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold text-gray-900 dark:text-slate-100">Notifications</p>
            <p className="text-xs text-gray-500 dark:text-slate-400">
              {unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}
            </p>
          </div>
          {loading && <CircularProgress size={16} />}
        </div>
        <Divider />

        <div className="max-h-80 overflow-y-auto divide-y divide-gray-100 dark:divide-slate-700">
          {items.length === 0 ? (
            <p className="text-sm text-gray-500 dark:text-slate-400 text-center py-6">No notifications yet.</p>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                onClick={() => handleMarkRead(item)}
                className={`px-4 py-3 text-sm transition ${
                  item.isRead
                    ? 'opacity-75'
                    : 'bg-primary-50/40 dark:bg-primary-500/10 cursor-pointer hover:bg-primary-50/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Chip size="small" label={item.type} color={StatusChipColor(item.type)} className="!h-5 !text-[10px]" />
                    <span className="font-semibold text-gray-800 dark:text-slate-100 truncate">{item.title}</span>
                  </div>
                  {canUpdate && !item.isRead && (
                    <DoneAllIcon sx={{ fontSize: 14 }} className="text-primary-600 shrink-0" />
                  )}
                </div>
                <p className="text-xs text-gray-600 dark:text-slate-300 line-clamp-2">{item.message}</p>
                <p className="text-[11px] text-gray-400 dark:text-slate-500 mt-1">{formatDateTime(item.createdAt)}</p>
              </div>
            ))
          )}
        </div>

        <Divider />
        <div className="p-2 flex justify-end">
          <Button
            component={RouterLink}
            to="/notifications"
            size="small"
            onClick={() => setAnchorEl(null)}
          >
            View all notifications
          </Button>
        </div>
      </Popover>
    </>
  );
}

export default HeaderNotificationsMenu;
