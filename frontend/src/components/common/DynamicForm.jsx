/**
 * RETAILQ - Reusable Dynamic Form
 * Renders a form from a declarative field config so every management
 * page's create/edit modal shares one implementation instead of
 * hand-rolling a form per entity. Supports the field types used across
 * the Core Retail Management module: text, number, textarea, select,
 * autocomplete, checkbox, date.
 *
 * field = {
 *   name, label, type, required?, options? (for select: [{value,label}]),
 *   helperText?, min?, step?, placeholder?
 * }
 *
 * `autocomplete` is a server-searched picker for lists that can grow large
 * (products, customers) - the form value is the record's id:
 *   { type: 'autocomplete', listFn: api.list, getFn: api.get, getOptionLabel: (record) => string }
 */
import { useEffect, useRef, useState } from 'react';
import {
  TextField,
  MenuItem,
  Checkbox,
  FormControlLabel,
  Button,
  CircularProgress,
  ToggleButton,
  ToggleButtonGroup,
} from '@mui/material';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import LinkIcon from '@mui/icons-material/Link';
import toast from 'react-hot-toast';
import { RemoteAutocompleteById } from './RemoteAutocomplete.jsx';

function fieldValue(values, field) {
  const v = values[field.name];
  if (field.type === 'checkbox') return !!v;
  if (v === null || v === undefined) return '';
  if (field.type === 'date' && v) {
    // Normalize Date/ISO-string to yyyy-mm-dd for <input type="date">
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
  }
  return v;
}

function FileOrLinkField({ field, value, error, helperText, disabled, onChange }) {
  const isUploadedPath = typeof value === 'string' && value.startsWith('/api/');
  const [sourceMode, setSourceMode] = useState(isUploadedPath ? 'upload' : 'link');
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef(null);

  const handleFilePick = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (field.maxSizeMb && file.size > field.maxSizeMb * 1024 * 1024) {
      toast.error(`File exceeds maximum size of ${field.maxSizeMb}MB`);
      e.target.value = '';
      return;
    }
    setUploading(true);
    try {
      const uploadedUrl = await field.onUpload(file);
      onChange(uploadedUrl);
      toast.success('File uploaded');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to upload file');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="mt-3 mb-2">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className="text-xs font-medium text-gray-600 dark:text-slate-300">{field.label}</span>
        <ToggleButtonGroup
          size="small"
          exclusive
          value={sourceMode}
          disabled={disabled || uploading}
          onChange={(_e, val) => {
            if (val) setSourceMode(val);
          }}
        >
          <ToggleButton value="link" className="!text-xs !py-0.5">
            <LinkIcon sx={{ fontSize: 14, mr: 0.4 }} /> Link
          </ToggleButton>
          <ToggleButton value="upload" className="!text-xs !py-0.5">
            <UploadFileIcon sx={{ fontSize: 14, mr: 0.4 }} /> Upload File
          </ToggleButton>
        </ToggleButtonGroup>
      </div>
      {sourceMode === 'link' ? (
        <TextField
          fullWidth
          size="small"
          placeholder={field.placeholder || 'https://...'}
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          error={error}
          helperText={helperText}
        />
      ) : (
        <div className="flex items-center gap-2 flex-wrap">
          <input ref={fileInputRef} type="file" hidden accept={field.accept || '*/*'} onChange={handleFilePick} />
          <Button
            size="small"
            variant="outlined"
            startIcon={uploading ? <CircularProgress size={14} /> : <UploadFileIcon />}
            disabled={disabled || uploading}
            onClick={() => fileInputRef.current?.click()}
          >
            {uploading ? 'Uploading…' : value && isUploadedPath ? 'Replace Uploaded File' : 'Choose Image / File'}
          </Button>
          {value && (
            <span className="text-xs text-gray-500 dark:text-slate-400 truncate max-w-xs">{value}</span>
          )}
        </div>
      )}
    </div>
  );
}

function DynamicForm({
  fields,
  values,
  errors = {},
  onChange,
  onSubmit,
  onCancel,
  loading,
  submitLabel = 'Save',
  mode = 'create',
}) {
  const [localErrors, setLocalErrors] = useState({});
  const visibleFields = fields.filter((f) => !(f.hiddenInModes || []).includes(mode));

  useEffect(() => {
    setLocalErrors({});
  }, [mode]);

  const mergedErrors = { ...localErrors, ...errors };

  const handleChange = (field, rawValue) => {
    let value = rawValue;
    if (field.type === 'number') value = rawValue === '' ? '' : Number(rawValue);
    if (field.type === 'checkbox') value = rawValue;
    setLocalErrors((prev) => {
      if (!prev[field.name]) return prev;
      const next = { ...prev };
      delete next[field.name];
      return next;
    });
    onChange(field.name, value);
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    const missing = {};
    for (const field of visibleFields) {
      const isRequired = typeof field.required === 'function' ? field.required(mode) : field.required;
      if (!isRequired || field.type === 'checkbox') continue;
      const val = values[field.name];
      if (val === undefined || val === null || String(val).trim() === '') {
        missing[field.name] = `${field.label} is required`;
      }
    }
    if (Object.keys(missing).length > 0) {
      setLocalErrors(missing);
      return;
    }
    setLocalErrors({});
    onSubmit();
  };

  return (
    <form onSubmit={handleFormSubmit} noValidate>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4">
        {visibleFields.map((field) => {
          const colSpan = field.fullWidth ? 'sm:col-span-2' : '';
          const isRequired = typeof field.required === 'function' ? field.required(mode) : !!field.required;
          const isDisabled = (field.disabledInModes || []).includes(mode);

          if (field.type === 'checkbox') {
            return (
              <div key={field.name} className={`mb-2 flex items-center ${colSpan}`}>
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={fieldValue(values, field)}
                      disabled={isDisabled}
                      onChange={(e) => handleChange(field, e.target.checked)}
                    />
                  }
                  label={field.label}
                />
              </div>
            );
          }

          if (field.type === 'autocomplete') {
            return (
              <div key={field.name} className={colSpan}>
                <RemoteAutocompleteById
                  fullWidth
                  margin="normal"
                  label={field.label}
                  placeholder={field.placeholder}
                  required={isRequired}
                  disabled={isDisabled}
                  listFn={field.listFn}
                  getFn={field.getFn}
                  getOptionLabel={field.getOptionLabel}
                  value={fieldValue(values, field)}
                  onChange={(id) => handleChange(field, id)}
                  error={!!mergedErrors[field.name]}
                  helperText={mergedErrors[field.name] || field.helperText}
                />
              </div>
            );
          }

          if (field.type === 'file-or-link') {
            return (
              <div key={field.name} className={colSpan}>
                <FileOrLinkField
                  field={field}
                  value={fieldValue(values, field)}
                  error={!!mergedErrors[field.name]}
                  helperText={mergedErrors[field.name] || field.helperText}
                  disabled={isDisabled}
                  onChange={(val) => handleChange(field, val)}
                />
              </div>
            );
          }

          if (field.type === 'select') {
            return (
              <TextField
                key={field.name}
                select
                fullWidth
                margin="normal"
                label={field.label}
                required={isRequired}
                disabled={isDisabled}
                value={fieldValue(values, field)}
                onChange={(e) => handleChange(field, e.target.value)}
                error={!!mergedErrors[field.name]}
                helperText={mergedErrors[field.name] || field.helperText}
                className={colSpan}
              >
                {!isRequired && (
                  <MenuItem value="">
                    <em>{field.placeholder || 'None'}</em>
                  </MenuItem>
                )}
                {(field.options || []).map((opt) => (
                  <MenuItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </MenuItem>
                ))}
              </TextField>
            );
          }

          return (
            <TextField
              key={field.name}
              fullWidth
              margin="normal"
              type={field.type === 'textarea' ? 'text' : field.type || 'text'}
              multiline={field.type === 'textarea'}
              minRows={field.type === 'textarea' ? 3 : undefined}
              label={field.label}
              required={isRequired}
              disabled={isDisabled}
              placeholder={field.placeholder}
              value={fieldValue(values, field)}
              onChange={(e) => handleChange(field, e.target.value)}
              error={!!mergedErrors[field.name]}
              helperText={mergedErrors[field.name] || field.helperText}
              inputProps={{ min: field.min, step: field.step }}
              InputLabelProps={field.type === 'date' ? { shrink: true } : undefined}
              className={colSpan}
            />
          );
        })}
      </div>

      <div className="flex justify-end gap-2 mt-5">
        <Button onClick={onCancel} color="inherit" disabled={loading}>
          Cancel
        </Button>
        <Button type="submit" variant="contained" disabled={loading}>
          {loading ? <CircularProgress size={18} color="inherit" /> : submitLabel}
        </Button>
      </div>
    </form>
  );
}

export default DynamicForm;
