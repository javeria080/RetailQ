/**
 * RETAILQ - Reusable Confirmation Dialog
 * Used for destructive/irreversible actions (delete a record, void a
 * sale, ...) across every management page.
 */
import { Dialog, DialogTitle, DialogContent, DialogActions, Button, CircularProgress } from '@mui/material';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';

function ConfirmDialog({
  open,
  title = 'Are you sure?',
  message = 'This action cannot be undone.',
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  loading = false,
  danger = true,
  onConfirm,
  onClose,
}) {
  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
      <DialogTitle className="flex items-center gap-2">
        <WarningAmberRoundedIcon color={danger ? 'error' : 'warning'} />
        <span className="font-semibold text-gray-900 dark:text-slate-100">{title}</span>
      </DialogTitle>
      <DialogContent>
        <p className="text-sm text-gray-600 dark:text-slate-300">{message}</p>
      </DialogContent>
      <DialogActions className="!px-6 !pb-4">
        <Button onClick={onClose} disabled={loading} color="inherit">
          {cancelLabel}
        </Button>
        <Button
          onClick={onConfirm}
          disabled={loading}
          variant="contained"
          color={danger ? 'error' : 'primary'}
        >
          {loading ? <CircularProgress size={18} color="inherit" /> : confirmLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default ConfirmDialog;
