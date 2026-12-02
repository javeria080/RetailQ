/**
 * RETAILQ - Inventory Management Page
 */
import { useEffect, useState } from 'react';
import { Alert, Button, Chip, CircularProgress, Table, TableBody, TableCell, TableHead, TableRow } from '@mui/material';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import HistoryIcon from '@mui/icons-material/History';
import ResourcePage from '../../components/common/ResourcePage.jsx';
import Modal from '../../components/common/Modal.jsx';
import CsvImportModal from '../../components/imports/CsvImportModal.jsx';
import { businessInsightsApi, inventoryApi, productsApi } from '../../api/retail.api';
import useAuth from '../../hooks/useAuth';
import { formatDate, formatDateTime } from '../../utils/retailConstants';
import { subscribeDataChanged } from '../../utils/appEvents';

const productLabel = (p) => `${p.name} (${p.sku})`;

const MOVEMENT_CHIP_COLOR = {
  SALE: 'primary',
  RESTOCK: 'success',
  VOID_RESTORE: 'info',
  REFUND_RESTORE: 'info',
  ADJUSTMENT: 'warning',
  IMPORT_ROLLBACK: 'default',
};

function InventoryPage() {
  const { hasPermission } = useAuth();
  const canImport = hasPermission('imports:create');
  const canReadInsights = hasPermission('business-insights:read');
  const [importOpen, setImportOpen] = useState(false);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [movementsOpen, setMovementsOpen] = useState(false);
  const [movements, setMovements] = useState([]);
  const [movementsLoading, setMovementsLoading] = useState(false);
  const [overstockAlerts, setOverstockAlerts] = useState([]);

  useEffect(() => {
    if (!canReadInsights) {
      setOverstockAlerts([]);
      return;
    }
    businessInsightsApi
      .list({ type: 'INVENTORY_OVERSTOCK', limit: 6, sortBy: 'metricValue', sortOrder: 'desc' })
      .then((res) => setOverstockAlerts(res.data?.data || []))
      .catch(() => setOverstockAlerts([]));
  }, [refreshTrigger, canReadInsights]);

  useEffect(() => {
    return subscribeDataChanged(() => setRefreshTrigger((n) => n + 1), { ignoreUrls: ['/notifications'] });
  }, []);

  const openMovements = async () => {
    setMovementsOpen(true);
    setMovementsLoading(true);
    try {
      const { data } = await inventoryApi.movements({ limit: 100 });
      setMovements(data.data || []);
    } catch (_err) {
      setMovements([]);
    } finally {
      setMovementsLoading(false);
    }
  };
  const config = {
    title: 'Inventory',
    description: 'Track stock levels, reorder thresholds, and warehouse locations.',
    resource: 'inventory',
    entityLabel: 'Inventory Record',
    api: inventoryApi,
    defaultSortBy: 'quantity',
    emptyValues: {
      productId: '',
      quantity: 0,
      reorderLevel: 10,
      reorderQuantity: 50,
      location: 'Main Warehouse',
    },
    columns: [
      { key: 'product', label: 'Product', render: (row) => row.product?.name || '—' },
      { key: 'quantity', label: 'Quantity', sortable: true },
      { key: 'reorderLevel', label: 'Reorder Level', sortable: true },
      { key: 'reorderQuantity', label: 'Reorder Qty' },
      { key: 'location', label: 'Location' },
      {
        key: 'status',
        label: 'Stock Status',
        render: (row) =>
          row.quantity <= row.reorderLevel ? (
            <Chip size="small" label="Low Stock" color="error" />
          ) : (
            <Chip size="small" label="In Stock" color="success" />
          ),
        exportValue: (row) => (row.quantity <= 0 ? 'Out of Stock' : row.quantity <= row.reorderLevel ? 'Low Stock' : 'In Stock'),
      },
      { key: 'lastRestockedAt', label: 'Last Restocked', render: (row) => formatDate(row.lastRestockedAt) },
    ],
    exportColumns: [
      { key: 'sku', label: 'SKU', exportValue: (row) => row.product?.sku || '' },
      { key: 'product', label: 'Product', exportValue: (row) => row.product?.name || '—' },
      { key: 'category', label: 'Category', exportValue: (row) => row.product?.category?.name || '—' },
      { key: 'quantity', label: 'Quantity' },
      { key: 'reorderLevel', label: 'Reorder Level' },
      { key: 'reorderQuantity', label: 'Reorder Qty' },
      { key: 'location', label: 'Location' },
      { key: 'status', label: 'Stock Status', exportValue: (row) => (row.quantity <= 0 ? 'Out of Stock' : row.quantity <= row.reorderLevel ? 'Low Stock' : 'In Stock') },
      { key: 'lastRestockedAt', label: 'Last Restocked', exportValue: (row) => formatDate(row.lastRestockedAt) },
    ],
    formFields: [
      {
        name: 'productId',
        label: 'Product',
        type: 'autocomplete',
        required: true,
        listFn: productsApi.list,
        getFn: productsApi.get,
        getOptionLabel: productLabel,
        fullWidth: true,
      },
      { name: 'quantity', label: 'Quantity', type: 'number', min: 0 },
      { name: 'reorderLevel', label: 'Reorder Level', type: 'number', min: 0 },
      { name: 'reorderQuantity', label: 'Reorder Quantity', type: 'number', min: 0 },
      { name: 'location', label: 'Location', type: 'text' },
      { name: 'lastRestockedAt', label: 'Last Restocked', type: 'date' },
    ],
    beforeSubmit: (values) => ({
      ...values,
      quantity: Number(values.quantity || 0),
      reorderLevel: Number(values.reorderLevel ?? 10),
      reorderQuantity: Number(values.reorderQuantity ?? 50),
      location: typeof values.location === 'string' && values.location.trim() ? values.location.trim() : null,
      lastRestockedAt: values.lastRestockedAt || null,
    }),
    headerExtra: () => (
      <>
        <Button variant="outlined" startIcon={<HistoryIcon />} onClick={openMovements}>
          Movement Log
        </Button>
        {canImport && (
          <Button variant="outlined" startIcon={<UploadFileIcon />} onClick={() => setImportOpen(true)}>
            Import / Restock CSV
          </Button>
        )}
      </>
    ),
  };

  return (
    <>
      {overstockAlerts.length > 0 && (
        <Alert severity="warning" className="mb-4 rounded-xl">
          <div className="font-semibold text-sm mb-1">
            AI Overstock &amp; Slow-Moving Stock Warnings ({overstockAlerts.length})
          </div>
          <div className="flex flex-wrap gap-2 mt-1">
            {overstockAlerts.map((item) => (
              <Chip
                key={item.id}
                size="small"
                color="warning"
                variant="outlined"
                label={`${item.title.replace(/^Overstock alert:\s*/i, '')} (${Math.round(Number(item.metricValue || 0))} on hand)`}
              />
            ))}
          </div>
        </Alert>
      )}
      <ResourcePage config={config} refreshTrigger={refreshTrigger} />
      <CsvImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        type="INVENTORY"
        title="Import / Restock Inventory CSV / Excel"
        onCompleted={() => setRefreshTrigger((n) => n + 1)}
      />
      <Modal
        open={movementsOpen}
        onClose={() => setMovementsOpen(false)}
        title="Inventory Movement Audit Log"
        maxWidth="lg"
      >
        {movementsLoading ? (
          <div className="flex justify-center py-8">
            <CircularProgress size={24} />
          </div>
        ) : !movements.length ? (
          <p className="text-sm text-gray-500 dark:text-slate-400 py-6 text-center">
            No stock movements recorded yet. Record a sale, restock, void/refund, or CSV import to populate the movement log.
          </p>
        ) : (
          <div className="overflow-x-auto max-h-[65vh]">
            <Table size="small">
              <TableHead>
                <TableRow className="bg-gray-50 dark:bg-slate-700/40">
                  <TableCell className="!font-semibold">Date</TableCell>
                  <TableCell className="!font-semibold">Product</TableCell>
                  <TableCell className="!font-semibold">Type</TableCell>
                  <TableCell className="!font-semibold">Delta</TableCell>
                  <TableCell className="!font-semibold">Before → After</TableCell>
                  <TableCell className="!font-semibold">Reason</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {movements.map((mv) => (
                  <TableRow key={mv.id} hover>
                    <TableCell className="whitespace-nowrap text-xs">{formatDateTime(mv.createdAt)}</TableCell>
                    <TableCell className="text-sm">
                      {mv.product ? `${mv.product.name} (${mv.product.sku})` : mv.productId}
                    </TableCell>
                    <TableCell>
                      <Chip size="small" color={MOVEMENT_CHIP_COLOR[mv.type] || 'default'} label={mv.type} />
                    </TableCell>
                    <TableCell className={`font-semibold text-sm ${mv.quantityDelta >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                      {mv.quantityDelta > 0 ? `+${mv.quantityDelta}` : mv.quantityDelta}
                    </TableCell>
                    <TableCell className="text-xs whitespace-nowrap">
                      {mv.previousQuantity} → <strong>{mv.newQuantity}</strong>
                    </TableCell>
                    <TableCell className="text-xs text-gray-500 dark:text-slate-400">{mv.reason || '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Modal>
    </>
  );
}

export default InventoryPage;
