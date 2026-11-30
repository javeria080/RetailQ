/**
 * RETAILQ - Recent Imports Widget
 */
import { Chip } from '@mui/material';
import { StatusChipColor, formatDateTime } from '../../utils/retailConstants';

function RecentImportsList({ imports }) {
  return (
    <ul className="divide-y divide-gray-50 dark:divide-slate-700/60">
      {imports.map((log) => (
        <li key={log.id} className="py-2.5 flex items-center justify-between text-sm">
          <div className="min-w-0 pr-2">
            <p className="font-medium text-gray-700 dark:text-slate-200 truncate">{log.fileName}</p>
            <p className="text-xs text-gray-400 dark:text-slate-500">
              {log.type} · {formatDateTime(log.createdAt)}
            </p>
          </div>
          <div className="text-right shrink-0">
            <Chip size="small" color={StatusChipColor(log.status)} label={log.status} />
            <p className="text-xs text-gray-400 dark:text-slate-500 mt-1">
              {log.importedRows} imported, {log.skippedRows} skipped
              {log.failedRows ? `, ${log.failedRows} failed` : ''}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

export default RecentImportsList;
