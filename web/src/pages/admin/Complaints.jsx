import { useState } from 'react';
import { Box, Button, Card, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { DataGrid } from '@mui/x-data-grid';
import AddIcon from '@mui/icons-material/Add';
import api from '../../api/client';
import { useApiMutation, useApiQuery } from '../../api/hooks';
import { useBranch } from '../../auth/BranchContext';
import PageHeader from '../../components/PageHeader';
import FormDialog from '../../components/FormDialog';
import StatusChip from '../../components/StatusChip';
import TenantPicker from '../../components/TenantPicker';
import { ENUMS, formatDateTime, fromNow, labelize, toOptions } from '../../utils/format';

export default function Complaints() {
  const { branchId } = useBranch();
  const [pagination, setPagination] = useState({ page: 0, pageSize: 20 });
  const [filters, setFilters] = useState({ status: '', category: '', priority: '', search: '' });
  const [selected, setSelected] = useState(null);
  const [creating, setCreating] = useState(false);

  const { data, isFetching } = useApiQuery('complaints', '/complaints', {
    page: pagination.page + 1,
    size: pagination.pageSize,
    branch_id: branchId,
    ...filters,
  });

  const invalidate = ['complaints', 'dashboard'];
  const update = useApiMutation(({ id, ...p }) => api.patch(`/complaints/${id}`, p), { invalidate, success: 'Complaint updated', onSuccess: () => setSelected(null) });
  const create = useApiMutation((p) => api.post('/complaints', p), { invalidate, success: 'Complaint logged', onSuccess: () => setCreating(false) });

  const columns = [
    {
      field: 'title',
      headerName: 'Complaint',
      flex: 1.6,
      minWidth: 220,
      renderCell: ({ row }) => (
        <Box sx={{ py: 1, lineHeight: 1.3 }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {row.title}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {labelize(row.category)} · {fromNow(row.created_at)}
          </Typography>
        </Box>
      ),
    },
    { field: 'tenant_name', headerName: 'Tenant', flex: 1, minWidth: 140, valueGetter: (_, r) => `${r.tenant_name}${r.room_number ? ` (${r.room_number})` : ''}` },
    { field: 'branch_name', headerName: 'Branch', flex: 1, minWidth: 130 },
    { field: 'assigned_to', headerName: 'Assigned to', flex: 1, minWidth: 120 },
    { field: 'priority', headerName: 'Priority', width: 110, renderCell: ({ value }) => <StatusChip value={value} /> },
    { field: 'status', headerName: 'Status', width: 130, renderCell: ({ value }) => <StatusChip value={value} /> },
  ];

  const filter = (key, label, options) => (
    <TextField select label={label} value={filters[key]} onChange={(e) => setFilters({ ...filters, [key]: e.target.value })} sx={{ minWidth: 150 }}>
      <MenuItem value="">All</MenuItem>
      {options.map((o) => (
        <MenuItem key={o} value={o}>
          {labelize(o)}
        </MenuItem>
      ))}
    </TextField>
  );

  return (
    <>
      <PageHeader
        title="Complaints"
        subtitle={`${data?.total ?? 0} complaints`}
        actions={
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setCreating(true)}>
            Log complaint
          </Button>
        }
      />
      <Card>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ p: 2 }}>
          <TextField placeholder="Search title or tenant" value={filters.search} onChange={(e) => setFilters({ ...filters, search: e.target.value })} sx={{ maxWidth: 300 }} />
          {filter('status', 'Status', ENUMS.complaintStatus)}
          {filter('category', 'Category', ENUMS.complaintCategories)}
          {filter('priority', 'Priority', ENUMS.complaintPriorities)}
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
          onRowClick={({ row }) => setSelected(row)}
          disableColumnMenu
          sx={{ border: 0, '& .MuiDataGrid-row': { cursor: 'pointer' } }}
        />
      </Card>

      <FormDialog
        open={Boolean(selected)}
        title={selected?.title}
        fields={[
          { name: 'status', label: 'Status', type: 'select', required: true, options: toOptions(ENUMS.complaintStatus), size: 6 },
          { name: 'priority', label: 'Priority', type: 'select', required: true, options: toOptions(ENUMS.complaintPriorities), size: 6 },
          { name: 'assigned_to', label: 'Assigned to (staff / vendor)' },
          { name: 'resolution_notes', label: 'Resolution notes', type: 'textarea' },
        ]}
        initialValues={selected || {}}
        loading={update.isPending}
        onClose={() => setSelected(null)}
        onSubmit={(p) => update.mutate({ id: selected.id, ...p })}
        submitLabel="Update"
      >
        {selected && (
          <Box sx={{ mt: 2, p: 2, bgcolor: 'grey.50', borderRadius: 2 }}>
            <Typography variant="caption" color="text.secondary">
              {selected.tenant_name} · {selected.branch_name} {selected.room_number ? `· Room ${selected.room_number}` : ''} · {formatDateTime(selected.created_at)}
            </Typography>
            <Typography variant="body2" sx={{ mt: 1, whiteSpace: 'pre-wrap' }}>
              {selected.description}
            </Typography>
            {selected.resolved_at && (
              <Typography variant="caption" color="success.main" sx={{ display: 'block', mt: 1 }}>
                Resolved {formatDateTime(selected.resolved_at)}
              </Typography>
            )}
          </Box>
        )}
      </FormDialog>
      <FormDialog
        open={creating}
        title="Log complaint on behalf of tenant"
        fields={[
          { name: 'tenant', label: 'Tenant', render: ({ value, setValue }) => <TenantPicker value={value} onChange={setValue} branchId={branchId} required /> },
          { name: 'category', label: 'Category', type: 'select', required: true, options: toOptions(ENUMS.complaintCategories), size: 6 },
          { name: 'priority', label: 'Priority', type: 'select', required: true, options: toOptions(ENUMS.complaintPriorities), size: 6 },
          { name: 'title', label: 'Title', required: true },
          { name: 'description', label: 'Description', type: 'textarea', required: true },
        ]}
        initialValues={{ priority: 'medium', category: 'other' }}
        loading={create.isPending}
        onClose={() => setCreating(false)}
        onSubmit={({ tenant, ...p }) => create.mutate({ ...p, tenant_id: tenant?.id })}
      />
    </>
  );
}
