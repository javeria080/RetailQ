/**
 * RETAILQ - Remote (server-searched) Autocomplete
 * A picker for lookup lists that can grow large (products, customers).
 * Typing runs a debounced server-side search through the resource's
 * existing list endpoint, so every record is reachable - not just the
 * first page loaded on mount.
 *
 * Two flavours:
 *   <RemoteAutocomplete value={object|null} onChange={(object|null) => ...} />
 *       - for hand-built forms that keep the whole selected record
 *         (e.g. SalesPage line items need the product's price).
 *   <RemoteAutocompleteById value={id} onChange={(id) => ...} getFn={api.get} />
 *       - for id-valued form fields; when editing, it fetches the selected
 *         record by id so its label can be shown even if it isn't in the
 *         current search results. Used by DynamicForm's `autocomplete` type.
 */
import { useEffect, useState } from 'react';
import { Autocomplete, CircularProgress, TextField } from '@mui/material';
import useRemoteOptions from '../../hooks/useRemoteOptions';

export function RemoteAutocomplete({
  listFn,
  value = null,
  onChange,
  getOptionLabel,
  label,
  placeholder,
  size,
  required,
  error,
  helperText,
  className,
  fullWidth,
  margin,
}) {
  const [open, setOpen] = useState(false);
  const { options, loading, setSearchTerm } = useRemoteOptions(listFn, { enabled: open });

  // Keep the selected record in the option list even when the current
  // search results no longer contain it (otherwise MUI warns that the value
  // matches no option).
  const shownOptions = value && !options.some((o) => o.id === value.id) ? [value, ...options] : options;

  return (
    <Autocomplete
      size={size}
      className={className}
      fullWidth={fullWidth}
      open={open}
      onOpen={() => setOpen(true)}
      onClose={() => setOpen(false)}
      options={shownOptions}
      value={value}
      loading={loading}
      // The server already filtered by the typed text - don't filter again on the client.
      filterOptions={(opts) => opts}
      getOptionLabel={(option) => (option ? getOptionLabel(option) : '')}
      isOptionEqualToValue={(option, selected) => option.id === selected.id}
      onChange={(e, selected) => onChange(selected)}
      onInputChange={(e, text, reason) => setSearchTerm(reason === 'input' ? text : '')}
      noOptionsText={loading ? 'Searching...' : 'No matches - try a different search'}
      renderInput={(params) => (
        <TextField
          {...params}
          label={label}
          placeholder={placeholder}
          required={required}
          error={error}
          helperText={helperText}
          margin={margin}
          InputProps={{
            ...params.InputProps,
            endAdornment: (
              <>
                {loading ? <CircularProgress color="inherit" size={16} /> : null}
                {params.InputProps.endAdornment}
              </>
            ),
          }}
        />
      )}
    />
  );
}

export function RemoteAutocompleteById({ value, onChange, getFn, ...rest }) {
  const [selected, setSelected] = useState(null);

  // Keep the shown record in step with the id the form holds (edit mode
  // loads a stored id; create mode / reset clears it).
  useEffect(() => {
    if (!value) {
      setSelected(null);
      return undefined;
    }
    if (selected && selected.id === value) return undefined;

    let cancelled = false;
    if (getFn) {
      getFn(value)
        .then(({ data }) => {
          if (!cancelled) setSelected(data.data || null);
        })
        .catch(() => {
          if (!cancelled) setSelected(null);
        });
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <RemoteAutocomplete
      {...rest}
      value={selected}
      onChange={(record) => {
        setSelected(record);
        onChange(record ? record.id : '');
      }}
    />
  );
}

export default RemoteAutocomplete;
