import { useState } from 'react';
import { Button, Card, CardContent, CardHeader, Grid, Stack, TextField, Typography } from '@mui/material';
import { useSnackbar } from 'notistack';
import api from '../api/client';
import { useApiMutation } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import PageHeader from '../components/PageHeader';
import { formatDateTime, labelize } from '../utils/format';

export default function Profile() {
  const { user } = useAuth();
  const { enqueueSnackbar } = useSnackbar();
  const [form, setForm] = useState({ current_password: '', new_password: '', confirm: '' });
  const change = useApiMutation((p) => api.post('/auth/change-password', p), {
    success: 'Password changed',
    onSuccess: () => setForm({ current_password: '', new_password: '', confirm: '' }),
  });

  const submit = (e) => {
    e.preventDefault();
    if (form.new_password !== form.confirm) {
      enqueueSnackbar('Passwords do not match', { variant: 'error' });
      return;
    }
    change.mutate({ current_password: form.current_password, new_password: form.new_password });
  };

  const info = [
    ['Name', user.full_name],
    ...(user.username ? [['Username', user.username]] : []),
    ['Email', user.email],
    ['Phone', user.phone || '—'],
    ['Role', labelize(user.role)],
    ['Branch', user.role === 'admin' ? 'All branches' : user.branch_name || '—'],
    ['Last login', formatDateTime(user.last_login_at)],
  ];

  return (
    <>
      <PageHeader title="My profile" />
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 6 }}>
          <Card>
            <CardHeader title="Account" />
            <CardContent>
              <Stack spacing={1.5}>
                {info.map(([label, value]) => (
                  <Stack key={label} direction="row" sx={{ justifyContent: 'space-between' }}>
                    <Typography color="text.secondary">{label}</Typography>
                    <Typography sx={{ fontWeight: 600 }}>{value}</Typography>
                  </Stack>
                ))}
              </Stack>
            </CardContent>
          </Card>
        </Grid>
        <Grid size={{ xs: 12, md: 6 }}>
          <Card>
            <CardHeader title="Change password" />
            <CardContent>
              <form onSubmit={submit}>
                <Stack spacing={2}>
                  <TextField type="password" label="Current password" required value={form.current_password} onChange={(e) => setForm({ ...form, current_password: e.target.value })} />
                  <TextField type="password" label="New password" required helperText="Minimum 8 characters" value={form.new_password} onChange={(e) => setForm({ ...form, new_password: e.target.value })} />
                  <TextField type="password" label="Confirm new password" required value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} />
                  <Button type="submit" variant="contained" disabled={change.isPending}>
                    Update password
                  </Button>
                </Stack>
              </form>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </>
  );
}
