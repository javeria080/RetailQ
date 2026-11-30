/**
 * RETAILQ - Low Stock Table Widget
 */
import { Chip } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';

function LowStockTable({ rows }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-gray-400 dark:text-slate-500 border-b border-gray-100 dark:border-slate-700">
            <th className="py-2 font-medium">Product</th>
            <th className="py-2 font-medium">SKU</th>
            <th className="py-2 font-medium text-right">On Hand</th>
            <th className="py-2 font-medium text-right">Reorder Level</th>
            <th className="py-2 font-medium text-right">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-50 dark:divide-slate-700/60">
          {rows.map((row) => (
            <tr key={row.id}>
              <td className="py-2 text-gray-700 dark:text-slate-200">{row.name}</td>
              <td className="py-2 text-gray-400 dark:text-slate-500">{row.sku}</td>
              <td className="py-2 text-right font-medium text-gray-800 dark:text-slate-100">{row.quantity}</td>
              <td className="py-2 text-right text-gray-400 dark:text-slate-500">{row.reorderLevel}</td>
              <td className="py-2 text-right">
                <Chip
                  size="small"
                  label={row.status}
                  color={row.status === 'Out of Stock' ? 'error' : 'warning'}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="text-right mt-3">
        <RouterLink to="/inventory" className="text-xs text-primary-600 dark:text-primary-400 hover:underline">
          Manage inventory →
        </RouterLink>
      </div>
    </div>
  );
}

export default LowStockTable;
