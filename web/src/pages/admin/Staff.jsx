import { useState } from 'react';
import { Button, Card, IconButton, Menu, MenuItem } from '@mui/material';
import { DataGrid } from '@mui/x-data-grid';
import AddIcon from '@mui/icons-material/Add';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import api from '../../api/client';
import { useApiMutation, useApiQuery, useBranches } from '../../api/hooks';
import PageHeader from '../../components/PageHeader';
import FormDialog from '../../components/FormDialog';
import StatusChip from '../../components/StatusChip';
import { formatDateTime, labelize } from '../../utils/format';

export default function Staff() {
  const { data: users = [], isFetching } = useApiQuery('users', '/users');
  const { data: branches = [] } = useBranches();
  const [dialog, setDialog] = useState(null);
  const [menu, setMenu] = useState(null);
  const branchOptions = branches.map((b) => ({ value: b.id, label: b.name }));
  const close = () => setDialog(null);

  const create = useApiMutation((p) => api.post('/users', p), { invalidate: ['users'], success: 'Staff account created', onSuccess: close });
  const update = useApiMutation(({ id, ...p }) => api.patch(`/users/${id}`, p), { invalidate: ['users'], success: 'Account updated', onSuccess: close });
  const reset = useApiMutation(({ id, ...p }) => api.post(`/users/${id}/reset-password`, p), { success: 'Password reset', onSuccess: close });

  const roleOptions = [
    { value: 'manager', label: 'Manager (single branch)' },
    { value: 'admin', label: 'Admin (all branches)' },
  ];

  const columns = [
    { field: 'full_name', headerName: 'Name', flex: 1, minWidth: 160 },
    { field: 'email', headerName: 'Email', flex: 1, minWidth: 200 },
    { field: 'phone', headerName: 'Phone', width: 140 },
    { field: 'role', headerName: 'Role', width: 110, valueFormatter: (v) => labelize(v) },
    { field: 'branch_name', headerName: 'Branch', flex: 1, minWidth: 140, valueGetter: (v, r) => (r.role === 'admin' ? 'All branches' : v) },
    { field: 'is_active', headerName: 'Status', width: 110, renderCell: ({ value }) => <StatusChip value={value ? 'active' : 'vacated'} /> },
    { field: 'last_login_at', headerName: 'Last login', width: 180, valueFormatter: (v) => formatDateTime(v) },
    {
      field: 'actions',
      headerName: '',
      width: 60,
      sortable: false,
      renderCell: ({ row }) => (
        <IconButton size="small" onClick={(e) => setMenu({ anchor: e.currentTarget, user: row })}>
          <MoreVertIcon />
        </IconButton>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Staff"
        subtitle="Admins and branch managers"
        actions={
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setDialog({ type: 'create' })}>
            Add staff
          </Button>
        }
      />
      <Card>
        <DataGrid autoHeight rows={users} columns={columns} loading={isFetching} disableRowSelectionOnClick disableColumnMenu hideFooter={users.length <= 100} sx={{ border: 0 }} />
      </Card>

      <Menu anchorEl={menu?.anchor} open={Boolean(menu)} onClose={() => setMenu(null)}>
        <MenuItem onClick={() => { setDialog({ type: 'edit', user: menu.user }); setMenu(null); }}>Edit</MenuItem>
        <MenuItem onClick={() => { setDialog({ type: 'reset', user: menu.user }); setMenu(null); }}>Reset password</MenuItem>
      </Menu>

      <FormDialog
        open={dialog?.type === 'create'}
        title="Add staff member"
        fields={[
          { name: 'full_name', label: 'Full name', required: true },
          { name: 'email', label: 'Email', type: 'email', required: true, size: 6 },
          { name: 'phone', label: 'Phone', size: 6 },
          { name: 'role', label: 'Role', type: 'select', required: true, options: roleOptions, size: 6 },
          { name: 'branch_id', label: 'Branch', type: 'select', options: branchOptions, size: 6, helperText: 'Required for managers' },
          { name: 'password', label: 'Temporary password', type: 'password', required: true, helperText: 'Minimum 8 characters' },
        ]}
        initialValues={{ role: 'manager' }}
        loading={create.isPending}
        onClose={close}
        onSubmit={(p) => create.mutate(p)}
      />
      <FormDialog
        open={dialog?.type === 'edit'}
        title={`Edit ${dialog?.user?.full_name || ''}`}
        fields={[
          { name: 'full_name', label: 'Full name', required: true },
          { name: 'phone', label: 'Phone', size: 6 },
          { name: 'role', label: 'Role', type: 'select', required: true, options: roleOptions, size: 6 },
          { name: 'branch_id', label: 'Branch', type: 'select', options: branchOptions },
          { name: 'is_active', label: 'Account active', type: 'checkbox' },
        ]}
        initialValues={dialog?.user || {}}
        loading={update.isPending}
        onClose={close}
        onSubmit={(p) => update.mutate({ id: dialog.user.id, ...p })}
      />
      <FormDialog
        open={dialog?.type === 'reset'}
        title={`Reset password · ${dialog?.user?.full_name || ''}`}
        fields={[{ name: 'new_password', label: 'New password', type: 'password', required: true }]}
        loading={reset.isPending}
        onClose={close}
        onSubmit={(p) => reset.mutate({ id: dialog.user.id, ...p })}
        submitLabel="Reset"
      />
    </>
  );
}
