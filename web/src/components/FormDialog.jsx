import { useEffect, useState } from 'react';
import {
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Grid,
  MenuItem,
  TextField,
  Typography,
} from '@mui/material';

/**
 * Declarative form dialog.
 * field: { name, label, type, options, required, size, helperText, disabled, section, render }
 * Empty optional values are omitted from the submitted payload.
 */
export default function FormDialog({
  open,
  title,
  fields,
  initialValues = {},
  onSubmit,
  onClose,
  onValuesChange,
  submitLabel = 'Save',
  loading = false,
  maxWidth = 'sm',
  children,
}) {
  const [values, setValues] = useState({});

  useEffect(() => {
    if (open) {
      const defaults = {};
      fields.forEach((f) => {
        defaults[f.name] = initialValues[f.name] ?? (f.type === 'checkbox' ? false : '');
      });
      setValues(defaults);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const setField = (name, value) => {
    const next = { ...values, [name]: value };
    setValues(onValuesChange ? onValuesChange(next, values, name) ?? next : next);
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const payload = {};
    fields.forEach((f) => {
      if (f.type === 'section') return;
      let value = values[f.name];
      if (value === '' || value === null || value === undefined) return;
      if (f.type === 'number') value = Number(value);
      if (f.type === 'datetime') value = new Date(value).toISOString();
      payload[f.name] = value;
    });
    onSubmit(payload, values);
  };

  return (
    <Dialog open={open} onClose={loading ? undefined : onClose} maxWidth={maxWidth} fullWidth>
      <form onSubmit={handleSubmit} noValidate={false}>
        <DialogTitle>{title}</DialogTitle>
        <DialogContent dividers>
          <Grid container spacing={2}>
            {fields.map((f) => {
              if (f.hidden) return null;
              if (f.type === 'section') {
                return (
                  <Grid size={12} key={f.name}>
                    <Typography variant="subtitle2" color="primary">
                      {f.label}
                    </Typography>
                  </Grid>
                );
              }
              const common = {
                label: f.label,
                required: f.required,
                disabled: f.disabled || loading,
                helperText: f.helperText,
              };
              let input;
              if (f.render) {
                input = f.render({ value: values[f.name], setValue: (v) => setField(f.name, v), values, setField });
              } else if (f.type === 'checkbox') {
                input = (
                  <>
                    <FormControlLabel
                      control={<Checkbox checked={Boolean(values[f.name])} onChange={(e) => setField(f.name, e.target.checked)} disabled={common.disabled} />}
                      label={f.label}
                    />
                    {f.helperText && (
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: -0.5 }}>
                        {f.helperText}
                      </Typography>
                    )}
                  </>
                );
              } else if (f.type === 'select') {
                input = (
                  <TextField select {...common} value={values[f.name] ?? ''} onChange={(e) => setField(f.name, e.target.value)}>
                    {!f.required && <MenuItem value="">{f.emptyLabel || <em>None</em>}</MenuItem>}
                    {(f.options || []).map((opt) => (
                      <MenuItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </MenuItem>
                    ))}
                  </TextField>
                );
              } else {
                const typeMap = { textarea: 'text', month: 'month', datetime: 'datetime-local' };
                input = (
                  <TextField
                    {...common}
                    type={typeMap[f.type] || f.type || 'text'}
                    multiline={f.type === 'textarea'}
                    minRows={f.type === 'textarea' ? 3 : undefined}
                    value={values[f.name] ?? ''}
                    onChange={(e) => setField(f.name, e.target.value)}
                    slotProps={{
                      inputLabel: ['date', 'month', 'datetime'].includes(f.type) ? { shrink: true } : undefined,
                      htmlInput: f.type === 'number' ? { min: f.min ?? 0, step: f.step ?? 'any' } : undefined,
                    }}
                  />
                );
              }
              return (
                <Grid key={f.name} size={{ xs: 12, sm: f.size || 12 }}>
                  {input}
                </Grid>
              );
            })}
          </Grid>
          {children}
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={loading}>
            {loading ? 'Saving…' : submitLabel}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
