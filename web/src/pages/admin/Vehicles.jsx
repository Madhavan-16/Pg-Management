import { useState } from 'react';
import { Button, Card, IconButton, MenuItem, Stack, TextField, Tooltip } from '@mui/material';
import { DataGrid } from '@mui/x-data-grid';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/EditOutlined';
import DeleteIcon from '@mui/icons-material/DeleteOutlined';
import TwoWheelerIcon from '@mui/icons-material/TwoWheeler';
import DirectionsCarIcon from '@mui/icons-material/DirectionsCar';
import PedalBikeIcon from '@mui/icons-material/PedalBike';
import api from '../../api/client';
import { useApiMutation, useApiQuery } from '../../api/hooks';
import { useBranch } from '../../auth/BranchContext';
import PageHeader from '../../components/PageHeader';
import FormDialog from '../../components/FormDialog';
import ConfirmDialog from '../../components/ConfirmDialog';
import TenantPicker from '../../components/TenantPicker';
import { ENUMS, formatCurrency, labelize, toOptions } from '../../utils/format';

const ICONS = { two_wheeler: <TwoWheelerIcon />, four_wheeler: <DirectionsCarIcon />, bicycle: <PedalBikeIcon /> };

export default function Vehicles() {
  const { branchId } = useBranch();
  const [pagination, setPagination] = useState({ page: 0, pageSize: 20 });
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const { data, isFetching } = useApiQuery('vehicles', '/vehicles', {
    page: pagination.page + 1,
    size: pagination.pageSize,
    branch_id: branchId,
    vehicle_type: type,
    search,
  });

  const save = useApiMutation(
    (p) => (editing?.id ? api.patch(`/vehicles/${editing.id}`, p) : api.post('/vehicles', p)),
    { invalidate: ['vehicles', 'dashboard'], success: 'Vehicle saved', onSuccess: () => setEditing(null) },
  );
  const remove = useApiMutation((id) => api.delete(`/vehicles/${id}`), {
    invalidate: ['vehicles', 'dashboard'],
    success: 'Vehicle removed',
    onSuccess: () => setDeleting(null),
  });

  const fields = [
    {
      name: 'tenant',
      label: 'Tenant',
      hidden: Boolean(editing?.id),
      render: ({ value, setValue }) => <TenantPicker value={value} onChange={setValue} branchId={branchId} required />,
    },
    { name: 'vehicle_type', label: 'Vehicle type', type: 'select', required: true, options: toOptions(ENUMS.vehicleTypes), size: 6 },
    { name: 'registration_number', label: 'Registration number', required: true, size: 6 },
    { name: 'make_model', label: 'Make / model', size: 6 },
    { name: 'color', label: 'Colour', size: 6 },
    { name: 'parking_slot', label: 'Parking slot', size: 6 },
    { name: 'monthly_fee', label: 'Monthly fee (₹)', type: 'number', size: 6, helperText: 'Defaults to branch parking fee' },
    { name: 'is_active', label: 'Active', type: 'checkbox' },
  ];

  const columns = [
    { field: 'vehicle_type', headerName: 'Type', width: 70, renderCell: ({ value }) => <Tooltip title={labelize(value)}>{ICONS[value]}</Tooltip> },
    { field: 'registration_number', headerName: 'Registration', flex: 1, minWidth: 140 },
    { field: 'make_model', headerName: 'Vehicle', flex: 1, minWidth: 140, valueGetter: (_, r) => [r.make_model, r.color].filter(Boolean).join(' · ') },
    { field: 'tenant_name', headerName: 'Owner', flex: 1, minWidth: 150 },
    { field: 'branch_name', headerName: 'Branch', flex: 1, minWidth: 140 },
    { field: 'parking_slot', headerName: 'Slot', width: 90 },
    { field: 'monthly_fee', headerName: 'Fee / month', width: 120, valueFormatter: (v) => formatCurrency(v) },
    {
      field: 'actions',
      headerName: '',
      width: 100,
      sortable: false,
      renderCell: ({ row }) => (
        <>
          <IconButton size="small" onClick={() => setEditing(row)}>
            <EditIcon fontSize="small" />
          </IconButton>
          <IconButton size="small" color="error" onClick={() => setDeleting(row)}>
            <DeleteIcon fontSize="small" />
          </IconButton>
        </>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Parking & Vehicles"
        subtitle={`${data?.total ?? 0} registered vehicles`}
        actions={
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditing({ vehicle_type: 'two_wheeler', is_active: true })}>
            Register vehicle
          </Button>
        }
      />
      <Card>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ p: 2 }}>
          <TextField placeholder="Search registration, slot or owner" value={search} onChange={(e) => setSearch(e.target.value)} sx={{ maxWidth: 360 }} />
          <TextField select label="Type" value={type} onChange={(e) => setType(e.target.value)} sx={{ maxWidth: 200 }}>
            <MenuItem value="">All</MenuItem>
            {ENUMS.vehicleTypes.map((t) => (
              <MenuItem key={t} value={t}>
                {labelize(t)}
              </MenuItem>
            ))}
          </TextField>
        </Stack>
        <DataGrid
          autoHeight
          rows={data?.items || []}
          columns={columns}
          rowCount={data?.total || 0}
          loading={isFetching}
          paginationMode="server"
          paginationModel={pagination}
          onPaginationModelChange={setPagination}
          pageSizeOptions={[10, 20, 50]}
          disableRowSelectionOnClick
          disableColumnMenu
          sx={{ border: 0 }}
        />
      </Card>

      <FormDialog
        open={Boolean(editing)}
        title={editing?.id ? `Edit ${editing.registration_number}` : 'Register vehicle'}
        fields={fields}
        initialValues={editing || {}}
        loading={save.isPending}
        onClose={() => setEditing(null)}
        onSubmit={(payload) => {
          const { tenant, ...rest } = payload;
          save.mutate(editing?.id ? rest : { ...rest, tenant_id: tenant?.id });
        }}
      />
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Remove vehicle?"
        message={`${deleting?.registration_number} will be removed from parking records.`}
        confirmLabel="Remove"
        loading={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => remove.mutate(deleting.id)}
      />
    </>
  );
}
