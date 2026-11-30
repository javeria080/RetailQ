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
import { useEffect, useState } from 'react';
import {
  TextField,
  MenuItem,
  Checkbox,
  FormControlLabel,
  Button,
  CircularProgress,
} from '@mui/material';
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
