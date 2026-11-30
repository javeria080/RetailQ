/**
 * RETAILQ - Reusable Modal
 * Thin wrapper around MUI Dialog so every management page (Products,
 * Sales, Categories, ...) opens create/edit forms the same way.
 */
import { Dialog, DialogTitle, DialogContent, IconButton } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';

function Modal({ open, onClose, title, maxWidth = 'sm', children }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullWidth
      maxWidth={maxWidth}
      PaperProps={{ sx: { borderRadius: 3 } }}
    >
      <DialogTitle className="flex items-center justify-between !pr-2 !bg-primary-50/60 dark:!bg-slate-700/40">
        <span className="font-semibold text-gray-900 dark:text-slate-100">{title}</span>
        <IconButton onClick={onClose} size="small" aria-label="Close dialog">
          <CloseIcon fontSize="small" />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers className="dark:!border-slate-700">
        {children}
      </DialogContent>
    </Dialog>
  );
}

export default Modal;
