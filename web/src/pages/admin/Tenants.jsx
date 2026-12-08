import { useMemo, useState } from 'react';
import { Box, Button, Card, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Menu, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { DataGrid } from '@mui/x-data-grid';
import PersonAddIcon from '@mui/icons-material/PersonAddAlt1';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import api from '../../api/client';
import { useApiMutation, useApiQuery } from '../../api/hooks';
import { useBranch } from '../../auth/BranchContext';
import PageHeader from '../../components/PageHeader';
import FormDialog from '../../components/FormDialog';
import StatusChip from '../../components/StatusChip';
import DocumentsPanel from '../../components/DocumentsPanel';
import { ENUMS, formatCurrency, formatDate, labelize, placeLabel, today, toOptions } from '../../utils/format';

const PROFILE_FIELDS = [
  { name: 'id_section', label: 'Identity & background', type: 'section' },
  { name: 'gender', label: 'Gender', type: 'select', options: toOptions(ENUMS.genders), size: 4 },
  { name: 'date_of_birth', label: 'Date of birth', type: 'date', size: 4 },
  { name: 'occupation', label: 'Occupation', size: 4 },
  { name: 'organization', label: 'Company / College', size: 6 },
  { name: 'id_proof_type', label: 'ID proof type', type: 'select', options: ENUMS.idProofs.map((v) => ({ value: v, label: v })), size: 3 },
  { name: 'id_proof_number', label: 'ID proof number', size: 3 },
  { name: 'permanent_address', label: 'Permanent address', type: 'textarea' },
  { name: 'emergency_contact_name', label: 'Emergency contact name', size: 6 },
  { name: 'emergency_contact_phone', label: 'Emergency contact phone', size: 6 },
  { name: 'notes', label: 'Internal notes', type: 'textarea' },
];

export default function Tenants() {
  const { branchId, branches } = useBranch();
  const [pagination, setPagination] = useState({ page: 0, pageSize: 20 });
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState(null); // { type, tenant }
  const [menu, setMenu] = useState(null);
  const [onboardBranch, setOnboardBranch] = useState('');

  const { data, isFetching } = useApiQuery('tenants', '/tenants', {
    page: pagination.page + 1,
    size: pagination.pageSize,
    branch_id: branchId,
    status,
    search,
  });

  const dialogBranch = dialog?.type === 'create' ? onboardBranch : dialog?.tenant?.branch_id;
  const { data: beds = [] } = useApiQuery('beds-available', '/beds/available', { branch_id: dialog?.type === 'transfer' ? '' : dialogBranch }, {
    enabled: Boolean(dialog && ['create', 'transfer'].includes(dialog.type)),
  });
  const bedOptions = beds.map((b) => ({ value: b.id, label: `${placeLabel(b)} · Bed ${b.bed_label} · ${formatCurrency(b.rent_per_bed)}` }));
  const transferOptions = beds.map((b) => ({
    value: b.id,
    label: `${branches.find((br) => br.id === b.branch_id)?.name || ''} · ${placeLabel(b)}-${b.bed_label} · ${formatCurrency(b.rent_per_bed)}`,
  }));

  const close = () => setDialog(null);
  const invalidate = ['tenants', 'rooms', 'beds-available', 'dashboard', 'branches'];
  const create = useApiMutation((p) => api.post('/tenants', p), { invalidate, success: (t) => `${t.full_name} onboarded`, onSuccess: close });
  const update = useApiMutation(({ id, ...p }) => api.patch(`/tenants/${id}`, p), { invalidate, success: 'Tenant updated', onSuccess: close });
  const transfer = useApiMutation(({ id, ...p }) => api.post(`/tenants/${id}/transfer`, p), { invalidate, success: 'Bed allocated', onSuccess: close });
  const vacate = useApiMutation(({ id, ...p }) => api.post(`/tenants/${id}/vacate`, p), { invalidate, success: 'Tenant checked out', onSuccess: close });

  const createFields = useMemo(
    () => [
      { name: 'basic', label: 'Basic details', type: 'section' },
      { name: 'full_name', label: 'Full name', required: true, size: 6 },
      { name: 'phone', label: 'Phone', required: true, size: 6, helperText: 'Used to sign in' },
      { name: 'email', label: 'Email', type: 'email', required: true, size: 6 },
      { name: 'password', label: 'Password', type: 'password', size: 6, helperText: 'Leave blank to use phone number' },
      { name: 'stay', label: 'Stay & allocation', type: 'section' },
      { name: 'branch_id', label: 'Branch', type: 'select', required: true, size: 6, options: branches.map((b) => ({ value: b.id, label: b.name })) },
      { name: 'bed_id', label: 'Bed', type: 'select', size: 6, options: bedOptions, emptyLabel: 'Allocate later' },
      { name: 'check_in_date', label: 'Check-in date', type: 'date', required: true, size: 4 },
      { name: 'monthly_rent', label: 'Monthly rent (₹)', type: 'number', size: 4, helperText: "Defaults to bed's rent" },
      { name: 'security_deposit', label: 'Security deposit (₹)', type: 'number', size: 4 },
      ...PROFILE_FIELDS,
    ],
    [branches, bedOptions],
  );

  const editFields = [
    { name: 'full_name', label: 'Full name', size: 6 },
    { name: 'phone', label: 'Phone', size: 6 },
    { name: 'check_in_date', label: 'Check-in date', type: 'date', required: true, size: 4 },
    { name: 'monthly_rent', label: 'Monthly rent (₹)', type: 'number', size: 4 },
    { name: 'security_deposit', label: 'Security deposit (₹)', type: 'number', size: 4 },
    ...PROFILE_FIELDS,
  ];

  const columns = [
    {
      field: 'full_name',
      headerName: 'Tenant',
      flex: 1.4,
      minWidth: 200,
      renderCell: ({ row }) => (
        <Box sx={{ lineHeight: 1.3, py: 1 }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {row.full_name}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {row.phone} · {row.email}
          </Typography>
        </Box>
      ),
    },
    { field: 'branch_name', headerName: 'Branch', flex: 1, minWidth: 140 },
    { field: 'room', headerName: 'Room / Bed', minWidth: 110, valueGetter: (_, row) => (row.room_number ? `${row.room_number} - ${row.bed_label}` : 'Unallocated') },
    { field: 'monthly_rent', headerName: 'Rent', minWidth: 110, valueFormatter: (v) => formatCurrency(v) },
    { field: 'check_in_date', headerName: 'Check-in', minWidth: 120, valueFormatter: (v) => formatDate(v) },
    { field: 'status', headerName: 'Status', minWidth: 130, renderCell: ({ value }) => <StatusChip value={value} /> },
    {
      field: 'actions',
      headerName: '',
      width: 60,
      sortable: false,
      renderCell: ({ row }) => (
        <IconButton size="small" onClick={(e) => setMenu({ anchor: e.currentTarget, tenant: row })}>
          <MoreVertIcon />
        </IconButton>
      ),
    },
  ];

  const openAction = (type) => {
    setDialog({ type, tenant: menu.tenant });
    setMenu(null);
  };

  return (
    <>
      <PageHeader
        title="Tenants"
        subtitle={`${data?.total ?? 0} tenants`}
        actions={
          <Button
            variant="contained"
            startIcon={<PersonAddIcon />}
            disabled={!branches.length}
            onClick={() => {
              setOnboardBranch(branchId || branches[0]?.id || '');
              setDialog({ type: 'create' });
            }}
          >
            Onboard tenant
          </Button>
        }
      />
      <Card>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ p: 2 }}>
          <TextField placeholder="Search name, phone or email" value={search} onChange={(e) => { setSearch(e.target.value); setPagination((p) => ({ ...p, page: 0 })); }} sx={{ maxWidth: 360 }} />
          <TextField select label="Status" value={status} onChange={(e) => setStatus(e.target.value)} sx={{ maxWidth: 200 }}>
            <MenuItem value="">All</MenuItem>
            {ENUMS.tenantStatus.map((s) => (
              <MenuItem key={s} value={s}>
                {labelize(s)}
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
          getRowHeight={() => 'auto'}
          disableRowSelectionOnClick
          disableColumnMenu
          sx={{ border: 0 }}
        />
      </Card>

      <Menu anchorEl={menu?.anchor} open={Boolean(menu)} onClose={() => setMenu(null)}>
        <MenuItem onClick={() => openAction('edit')}>View / edit details</MenuItem>
        <MenuItem onClick={() => openAction('documents')}>ID documents</MenuItem>
        {menu?.tenant.status !== 'vacated' && <MenuItem onClick={() => openAction('transfer')}>{menu?.tenant.bed_id ? 'Change bed' : 'Allocate bed'}</MenuItem>}
        {menu?.tenant.status === 'active' && <MenuItem onClick={() => openAction('notice')}>Mark notice period</MenuItem>}
        {menu?.tenant.status === 'notice_period' && (
          <MenuItem onClick={() => { update.mutate({ id: menu.tenant.id, status: 'active' }); setMenu(null); }}>Withdraw notice</MenuItem>
        )}
        {menu?.tenant.status !== 'vacated' && (
          <MenuItem sx={{ color: 'error.main' }} onClick={() => openAction('vacate')}>
            Check out (vacate)
          </MenuItem>
        )}
      </Menu>

      <FormDialog
        open={dialog?.type === 'create'}
        title="Onboard new tenant"
        fields={createFields}
        initialValues={{ branch_id: onboardBranch, check_in_date: today() }}
        onValuesChange={(next, prev, name) => {
          if (name === 'branch_id') {
            setOnboardBranch(next.branch_id);
            return { ...next, bed_id: '' };
          }
          return next;
        }}
        loading={create.isPending}
        onClose={close}
        onSubmit={(p) => create.mutate(p)}
        submitLabel="Onboard"
        maxWidth="md"
      />
      <FormDialog
        open={dialog?.type === 'edit'}
        title={`Tenant · ${dialog?.tenant?.full_name || ''}`}
        fields={editFields}
        initialValues={dialog?.tenant || {}}
        loading={update.isPending}
        onClose={close}
        onSubmit={(p) => update.mutate({ id: dialog.tenant.id, ...p })}
        maxWidth="md"
      />
      <FormDialog
        open={dialog?.type === 'transfer'}
        title={`Allocate bed · ${dialog?.tenant?.full_name || ''}`}
        fields={[
          { name: 'bed_id', label: 'Available bed', type: 'select', required: true, options: transferOptions },
          { name: 'monthly_rent', label: 'New monthly rent (₹)', type: 'number', helperText: 'Leave blank to keep current rent' },
        ]}
        loading={transfer.isPending}
        onClose={close}
        onSubmit={(p) => transfer.mutate({ id: dialog.tenant.id, ...p })}
      />
      <FormDialog
        open={dialog?.type === 'notice'}
        title="Mark notice period"
        fields={[{ name: 'notice_date', label: 'Notice given on', type: 'date', required: true }]}
        initialValues={{ notice_date: today() }}
        loading={update.isPending}
        onClose={close}
        onSubmit={(p) => update.mutate({ id: dialog.tenant.id, status: 'notice_period', ...p })}
      />
      <FormDialog
        open={dialog?.type === 'vacate'}
        title={`Check out ${dialog?.tenant?.full_name || ''}`}
        fields={[
          { name: 'check_out_date', label: 'Check-out date', type: 'date', required: true },
          { name: 'notes', label: 'Notes (deposit refund, damages…)', type: 'textarea' },
        ]}
        initialValues={{ check_out_date: today() }}
        loading={vacate.isPending}
        onClose={close}
        onSubmit={(p) => vacate.mutate({ id: dialog.tenant.id, ...p })}
        submitLabel="Check out"
      />
      <Dialog open={dialog?.type === 'documents'} onClose={close} maxWidth="sm" fullWidth>
        <DialogTitle>ID documents · {dialog?.tenant?.full_name}</DialogTitle>
        <DialogContent dividers>
          {dialog?.type === 'documents' && (
            <DocumentsPanel
              queryKey={`tenant-documents-${dialog.tenant.id}`}
              listUrl={`/tenants/${dialog.tenant.id}/documents`}
              uploadUrl={`/tenants/${dialog.tenant.id}/documents`}
              staff
            />
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={close}>Close</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
