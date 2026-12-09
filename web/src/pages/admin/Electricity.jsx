import { useMemo, useState } from 'react';
import { Alert, Button, Card, IconButton, Stack, TextField } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/DeleteOutlined';
import api from '../../api/client';
import { useApiMutation, useApiQuery } from '../../api/hooks';
import { useBranch } from '../../auth/BranchContext';
import PageHeader from '../../components/PageHeader';
import FormDialog from '../../components/FormDialog';
import ConfirmDialog from '../../components/ConfirmDialog';
import ProcessHelp from '../../components/ProcessHelp';
import SimpleDataGrid from '../../components/SimpleDataGrid';
import { currentMonth, formatCurrency, formatMonth, placeLabel } from '../../utils/format';

export default function Electricity() {
  const { branchId } = useBranch();
  const [month, setMonth] = useState(currentMonth());
  const [open, setOpen] = useState(false);
  const [meterKind, setMeterKind] = useState('room');
  const [preview, setPreview] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const { data: bills = [], isFetching } = useApiQuery('electricity', '/electricity', { branch_id: branchId, month });
  const { data: rooms = [] } = useApiQuery('rooms', '/rooms', { branch_id: branchId || undefined }, { enabled: open || Boolean(branchId) });
  const { data: areas = [] } = useApiQuery('shared-areas', '/shared-areas', { branch_id: branchId || undefined }, { enabled: open || Boolean(branchId) });

  const save = useApiMutation((p) => api.post('/electricity', p), {
    invalidate: ['electricity'],
    success: (b) => `Bill saved: ${formatCurrency(b.total_amount)} (${formatCurrency(b.per_tenant_amount)} per person)`,
    onSuccess: () => setOpen(false),
  });
  const remove = useApiMutation((id) => api.delete(`/electricity/${id}`), {
    invalidate: ['electricity'],
    success: 'Bill deleted',
    onSuccess: () => setDeleting(null),
  });

  const [form, setForm] = useState({});
  const hasValue = (v) => v !== '' && v !== null && v !== undefined;
  const previousReading = hasValue(form.previous_reading) ? Number(form.previous_reading) : preview?.last_reading;
  const rate = hasValue(form.rate_per_unit) ? Number(form.rate_per_unit) : preview?.rate_per_unit;
  const units =
    hasValue(form.current_reading) && previousReading != null ? Math.max(Number(form.current_reading) - previousReading, 0) : null;

  const expected = branchId ? rooms.length + areas.length : 0;
  const recorded = month ? bills.length : null;
  const meterComplete = expected > 0 && recorded === expected;

  const columns = useMemo(() => {
    const base = [
      { field: 'meter_label', headerName: 'Meter', flex: 1, minWidth: 220 },
      !branchId && { field: 'branch_name', headerName: 'Branch', flex: 1, minWidth: 140 },
      { field: 'billing_month', headerName: 'Month', width: 110, valueFormatter: (v) => formatMonth(v) },
      { field: 'units_consumed', headerName: 'Units', width: 80 },
      { field: 'total_amount', headerName: 'Total', width: 100, valueFormatter: (v) => formatCurrency(v) },
      { field: 'occupant_count', headerName: 'Split by', width: 90 },
      { field: 'per_tenant_amount', headerName: 'Per person', width: 110, valueFormatter: (v) => formatCurrency(v) },
      {
        field: 'actions',
        headerName: '',
        width: 52,
        sortable: false,
        renderCell: ({ row }) => (
          <IconButton size="small" color="error" onClick={() => setDeleting(row)}>
            <DeleteIcon fontSize="small" />
          </IconButton>
        ),
      },
    ].filter(Boolean);
    return base;
  }, [branchId]);

  return (
    <>
      <PageHeader
        title="Electricity"
        subtitle="Record the month when the meter was read. That share is added to the next month's rent invoice."
        actions={
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => { setPreview(null); setForm({}); setMeterKind('room'); setOpen(true); }}>
            Record reading
          </Button>
        }
      />

      <ProcessHelp
        title="Monthly meter routine"
        steps={[
          'For every room and hall: Record reading → Room or hall meter (split among that room only).',
          'For each shared bathroom (room + hall on Rooms page): Record reading → Shared bathroom.',
          'Next month: Rent & payments → Generate monthly invoices (includes previous month electricity).',
          'If you enter readings late: open an invoice → Recalculate charges.',
        ]}
      />

      {branchId && month && expected > 0 && (
        <Alert severity={meterComplete ? 'success' : 'warning'} sx={{ mb: 2 }}>
          {meterComplete
            ? `All ${expected} meters recorded for ${formatMonth(month)}.`
            : `Recorded ${recorded} of ${expected} meters for ${formatMonth(month)} (each room/hall + each shared bathroom).`}
        </Alert>
      )}

      <Card>
        <Stack direction="row" spacing={2} sx={{ p: 2, alignItems: 'center', flexWrap: 'wrap' }}>
          <TextField type="month" label="Month" value={month} onChange={(e) => setMonth(e.target.value)} sx={{ maxWidth: 180 }} slotProps={{ inputLabel: { shrink: true } }} />
          <Button size="small" onClick={() => setMonth('')}>
            All months
          </Button>
        </Stack>
        <SimpleDataGrid autoHeight rows={bills} columns={columns} loading={isFetching} getRowId={(r) => r.id} />
      </Card>

      <FormDialog
        open={open}
        title="Record meter reading"
        fields={[
          {
            name: 'meter_kind',
            label: 'Meter type',
            type: 'select',
            required: true,
            options: [
              { value: 'room', label: 'Room or hall' },
              { value: 'shared', label: 'Shared bathroom' },
            ],
          },
          {
            name: 'room_id',
            label: 'Room or hall',
            type: 'select',
            required: meterKind === 'room',
            hidden: meterKind !== 'room',
            options: rooms.map((r) => ({ value: r.id, label: placeLabel(r) })),
          },
          {
            name: 'shared_area_id',
            label: 'Shared bathroom',
            type: 'select',
            required: meterKind === 'shared',
            hidden: meterKind !== 'shared',
            options: areas.map((area) => ({ value: area.id, label: area.name })),
            helperText: areas.length ? 'Split across everyone in the linked room and hall' : 'Link room + hall on Rooms & beds first',
          },
          { name: 'billing_month', label: 'Usage month', type: 'month', required: true, size: 6 },
          { name: 'previous_reading', label: 'Previous reading', type: 'number', size: 6, helperText: preview ? `Last: ${preview.last_reading}` : 'Filled from last bill' },
          { name: 'current_reading', label: 'Current reading', type: 'number', required: true, size: 6 },
          { name: 'rate_per_unit', label: 'Rate per unit (₹)', type: 'number', size: 6, helperText: preview ? `Branch rate: ₹${preview.rate_per_unit}` : undefined },
          { name: 'notes', label: 'Notes', type: 'textarea' },
        ]}
        initialValues={{ meter_kind: 'room', billing_month: month || currentMonth() }}
        onValuesChange={(next, prev, name) => {
          let updated = next;
          if (name === 'meter_kind') {
            setMeterKind(next.meter_kind || 'room');
            setPreview(null);
            updated = { ...next, room_id: '', shared_area_id: '' };
          }
          if (name === 'room_id' || name === 'shared_area_id') {
            setPreview(null);
            const id = next[name];
            if (id) {
              const url = name === 'room_id'
                ? `/electricity/rooms/${id}/last-reading`
                : `/electricity/shared-areas/${id}/last-reading`;
              api.get(url).then(({ data }) => setPreview(data));
            }
          }
          setForm(updated);
          return updated;
        }}
        loading={save.isPending}
        onClose={() => setOpen(false)}
        onSubmit={(payload) => {
          const body = { ...payload };
          delete body.meter_kind;
          if (meterKind === 'room') delete body.shared_area_id;
          else delete body.room_id;
          save.mutate(body);
        }}
      >
        {units !== null && rate != null && (
          <Alert severity="info" sx={{ mt: 2 }}>
            {units} units × ₹{rate} = {formatCurrency(units * rate)} (then split by occupants shown after save)
          </Alert>
        )}
      </FormDialog>
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete bill?"
        message="Invoices already generated keep their electricity amount until you recalculate them."
        confirmLabel="Delete"
        loading={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => remove.mutate(deleting.id)}
      />
    </>
  );
}