import { useState } from 'react';
import { Alert, Button, Card, IconButton, Stack, TextField } from '@mui/material';
import { DataGrid } from '@mui/x-data-grid';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/DeleteOutlined';
import api from '../../api/client';
import { useApiMutation, useApiQuery } from '../../api/hooks';
import { useBranch } from '../../auth/BranchContext';
import PageHeader from '../../components/PageHeader';
import FormDialog from '../../components/FormDialog';
import ConfirmDialog from '../../components/ConfirmDialog';
import { currentMonth, formatCurrency, formatMonth, placeLabel } from '../../utils/format';

export default function Electricity() {
  const { branchId } = useBranch();
  const [month, setMonth] = useState(currentMonth());
  const [open, setOpen] = useState(false);
  const [meterKind, setMeterKind] = useState('room');
  const [preview, setPreview] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const { data: bills = [], isFetching } = useApiQuery('electricity', '/electricity', { branch_id: branchId, month });
  const { data: rooms = [] } = useApiQuery('rooms', '/rooms', { branch_id: branchId }, { enabled: open });
  const { data: areas = [] } = useApiQuery('shared-areas', '/shared-areas', { branch_id: branchId }, { enabled: open });

  const save = useApiMutation((p) => api.post('/electricity', p), {
    invalidate: ['electricity'],
    success: (b) => `Bill saved: ${formatCurrency(b.total_amount)} (${formatCurrency(b.per_tenant_amount)} per tenant)`,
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

  const columns = [
    { field: 'meter_label', headerName: 'Meter', flex: 1, minWidth: 220 },
    { field: 'branch_name', headerName: 'Branch', flex: 1, minWidth: 140 },
    { field: 'billing_month', headerName: 'Month', width: 110, valueFormatter: (v) => formatMonth(v) },
    { field: 'previous_reading', headerName: 'Previous', width: 100 },
    { field: 'current_reading', headerName: 'Current', width: 100 },
    { field: 'units_consumed', headerName: 'Units', width: 90 },
    { field: 'rate_per_unit', headerName: 'Rate', width: 90, valueFormatter: (v) => formatCurrency(v) },
    { field: 'total_amount', headerName: 'Total', width: 110, valueFormatter: (v) => formatCurrency(v) },
    { field: 'occupant_count', headerName: 'Occupants', width: 100 },
    { field: 'per_tenant_amount', headerName: 'Per tenant', width: 120, valueFormatter: (v) => formatCurrency(v) },
    {
      field: 'actions',
      headerName: '',
      width: 60,
      sortable: false,
      renderCell: ({ row }) => (
        <IconButton size="small" color="error" onClick={() => setDeleting(row)}>
          <DeleteIcon fontSize="small" />
        </IconButton>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Electricity"
        subtitle="Room meters split among that room only; shared bathroom meters split among the linked room and hall. Usage month is billed on the next rent invoice."
        actions={
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => { setPreview(null); setForm({}); setMeterKind('room'); setOpen(true); }}>
            Record reading
          </Button>
        }
      />
      <Card>
        <Stack direction="row" spacing={2} sx={{ p: 2 }}>
          <TextField type="month" label="Month" value={month} onChange={(e) => setMonth(e.target.value)} sx={{ maxWidth: 180 }} slotProps={{ inputLabel: { shrink: true } }} />
          <Button size="small" onClick={() => setMonth('')}>
            All months
          </Button>
        </Stack>
        <DataGrid autoHeight rows={bills} columns={columns} loading={isFetching} pageSizeOptions={[25, 50, 100]} initialState={{ pagination: { paginationModel: { pageSize: 25 } } }} disableRowSelectionOnClick disableColumnMenu sx={{ border: 0 }} />
      </Card>

      <FormDialog
        open={open}
        title="Record meter reading"
        fields={[
          {
            name: 'meter_kind',
            label: 'Meter',
            type: 'select',
            required: true,
            options: [
              { value: 'room', label: 'Room or hall meter' },
              { value: 'shared', label: 'Shared bathroom' },
            ],
          },
          {
            name: 'room_id',
            label: 'Room or hall',
            type: 'select',
            required: meterKind === 'room',
            hidden: meterKind !== 'room',
            options: rooms.map((r) => ({ value: r.id, label: `${r.branch_name} · ${placeLabel(r)}` })),
          },
          {
            name: 'shared_area_id',
            label: 'Shared bathroom',
            type: 'select',
            required: meterKind === 'shared',
            hidden: meterKind !== 'shared',
            options: areas.map((area) => ({ value: area.id, label: `${area.branch_name} · ${area.name}` })),
            helperText: areas.length ? 'Split across the linked room and hall' : 'Link a room and a hall on the Rooms page first',
          },
          { name: 'billing_month', label: 'Billing month', type: 'month', required: true, size: 6 },
          { name: 'previous_reading', label: 'Previous reading', type: 'number', size: 6, helperText: preview ? `Last recorded: ${preview.last_reading}` : 'Auto-filled from last bill' },
          { name: 'current_reading', label: 'Current reading', type: 'number', required: true, size: 6 },
          { name: 'rate_per_unit', label: 'Rate per unit (₹)', type: 'number', size: 6, helperText: preview ? `Branch rate: ₹${preview.rate_per_unit}` : 'Defaults to branch rate' },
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
            {units} units × ₹{rate} = {formatCurrency(units * rate)}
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
