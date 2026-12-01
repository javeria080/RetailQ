/**
 * RETAILQ - Reusable "Export / Generate File" Button with Excel (.xlsx) & CSV Menu
 * Used on every data list page (via ResourcePage and standalone DataTable pages).
 */
import { useState } from 'react';
import { Button, CircularProgress, ListItemIcon, ListItemText, Menu, MenuItem } from '@mui/material';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import TableViewOutlinedIcon from '@mui/icons-material/TableViewOutlined';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import toast from 'react-hot-toast';
import { exportRowsToFile } from '../../utils/exportTableData';

function ExportMenuButton({
  columns,
  rows = null,
  fetchRows = null,
  fileName = 'export',
  sheetName = 'Data',
  label = 'Export / Generate File',
  size = 'medium',
  variant = 'outlined',
  disabled = false,
}) {
  const [anchorEl, setAnchorEl] = useState(null);
  const [exporting, setExporting] = useState(false);

  const handleExport = async (format) => {
    setAnchorEl(null);
    setExporting(true);
    try {
      const dataRows = typeof fetchRows === 'function' ? await fetchRows() : rows || [];
      if (!dataRows.length) {
        toast.error('No matching records to export');
        return;
      }
      exportRowsToFile({
        rows: dataRows,
        columns,
        fileName,
        sheetName,
        format,
      });
      toast.success(`Exported ${dataRows.length} row(s) as .${format}`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to export data');
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <Button
        variant={variant}
        size={size}
        disabled={disabled || exporting}
        startIcon={exporting ? <CircularProgress size={16} color="inherit" /> : <FileDownloadOutlinedIcon />}
        onClick={(e) => setAnchorEl(e.currentTarget)}
        className="whitespace-nowrap shrink-0"
      >
        {exporting ? 'Exporting…' : label}
      </Button>
      <Menu anchorEl={anchorEl} open={Boolean(anchorEl)} onClose={() => setAnchorEl(null)}>
        <MenuItem onClick={() => handleExport('xlsx')}>
          <ListItemIcon>
            <TableViewOutlinedIcon fontSize="small" color="success" />
          </ListItemIcon>
          <ListItemText primary="Excel Workbook (.xlsx)" secondary="Formatted columns, respects search & filters" />
        </MenuItem>
        <MenuItem onClick={() => handleExport('csv')}>
          <ListItemIcon>
            <DescriptionOutlinedIcon fontSize="small" color="primary" />
          </ListItemIcon>
          <ListItemText primary="CSV File (.csv)" secondary="Comma-separated values, respects search & filters" />
        </MenuItem>
      </Menu>
    </>
  );
}

export default ExportMenuButton;
