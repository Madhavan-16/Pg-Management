import { useState } from 'react';
import { Box, Button, Card, CardActions, CardContent, Chip, Grid, IconButton, LinearProgress, Stack, Tooltip, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/EditOutlined';
import DeleteIcon from '@mui/icons-material/DeleteOutlined';
import PlaceIcon from '@mui/icons-material/PlaceOutlined';
import PhoneIcon from '@mui/icons-material/PhoneOutlined';
import api from '../../api/client';
import { useApiMutation, useBranches } from '../../api/hooks';
import { useAuth } from '../../auth/AuthContext';
import PageHeader from '../../components/PageHeader';
import FormDialog from '../../components/FormDialog';
import ConfirmDialog from '../../components/ConfirmDialog';
import EmptyState from '../../components/EmptyState';
import { formatCurrency } from '../../utils/format';

const FIELDS = [
  { name: 'name', label: 'Branch name', required: true, size: 8 },
  { name: 'code', label: 'Code', required: true, size: 4, helperText: 'Short unique code, e.g. KOR' },
  { name: 'address', label: 'Address', required: true },
  { name: 'city', label: 'City', required: true, size: 4 },
  { name: 'state', label: 'State', size: 4 },
  { name: 'pincode', label: 'Pincode', size: 4 },
  { name: 'phone', label: 'Phone', size: 6 },
  { name: 'email', label: 'Email', type: 'email', size: 6 },
  { name: 'billing', label: 'Billing & parking', type: 'section' },
  { name: 'electricity_rate', label: 'Electricity rate / unit (₹)', type: 'number', required: true, size: 6 },
  { name: 'total_parking_slots', label: 'Parking slots', type: 'number', size: 6 },
  { name: 'parking_fee_two_wheeler', label: '2-wheeler parking fee / month', type: 'number', size: 6 },
  { name: 'parking_fee_four_wheeler', label: '4-wheeler parking fee / month', type: 'number', size: 6 },
  { name: 'amenities', label: 'Amenities', type: 'textarea', helperText: 'Comma separated, e.g. WiFi, Meals, Laundry' },
  { name: 'is_active', label: 'Branch is active', type: 'checkbox' },
];

export default function Branches() {
  const { isAdmin } = useAuth();
  const { data: branches = [], isLoading } = useBranches();
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const save = useApiMutation(
    (payload) => (editing?.id ? api.patch(`/branches/${editing.id}`, payload) : api.post('/branches', payload)),
    { invalidate: ['branches', 'dashboard'], success: 'Branch saved', onSuccess: () => setEditing(null) },
  );
  const remove = useApiMutation((id) => api.delete(`/branches/${id}`), {
    invalidate: ['branches'],
    success: 'Branch deleted',
    onSuccess: () => setDeleting(null),
  });

  return (
    <>
      <PageHeader
        title="Branches"
        subtitle="All PG properties under management"
        actions={
          isAdmin && (
            <Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditing({ electricity_rate: 8, is_active: true })}>
              Add branch
            </Button>
          )
        }
      />
      {isLoading && <LinearProgress />}
      {!isLoading && !branches.length && <EmptyState title="No branches yet" message="Add your first PG branch to get started." />}
      <Grid container spacing={2}>
        {branches.map((b) => {
          const rate = b.total_beds ? Math.round((b.occupied_beds * 100) / b.total_beds) : 0;
          return (
            <Grid key={b.id} size={{ xs: 12, md: 6, xl: 4 }}>
              <Card sx={{ height: '100%', display: 'flex', flexDirection: 'column', opacity: b.is_active ? 1 : 0.6 }}>
                <CardContent sx={{ flex: 1 }}>
                  <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <Box>
                      <Typography variant="h6">{b.name}</Typography>
                      <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', color: 'text.secondary' }}>
                        <PlaceIcon fontSize="small" />
                        <Typography variant="body2">
                          {b.address}, {b.city}
                        </Typography>
                      </Stack>
                      {b.phone && (
                        <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', color: 'text.secondary' }}>
                          <PhoneIcon fontSize="small" />
                          <Typography variant="body2">{b.phone}</Typography>
                        </Stack>
                      )}
                    </Box>
                    <Stack direction="row" spacing={0.5}>
                      <Chip size="small" label={b.code} />
                      {!b.is_active && <Chip size="small" label="Inactive" />}
                    </Stack>
                  </Stack>

                  <Grid container spacing={1} sx={{ mt: 2 }}>
                    {[
                      ['Rooms', b.total_rooms],
                      ['Beds', b.total_beds],
                      ['Tenants', b.active_tenants],
                      ['Power/unit', formatCurrency(b.electricity_rate)],
                    ].map(([label, value]) => (
                      <Grid key={label} size={3}>
                        <Typography variant="caption" color="text.secondary">
                          {label}
                        </Typography>
                        <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                          {value}
                        </Typography>
                      </Grid>
                    ))}
                  </Grid>
                  <Box sx={{ mt: 2 }}>
                    <Stack direction="row" sx={{ justifyContent: 'space-between' }}>
                      <Typography variant="caption">Occupancy</Typography>
                      <Typography variant="caption">
                        {b.occupied_beds}/{b.total_beds} · {rate}%
                      </Typography>
                    </Stack>
                    <LinearProgress variant="determinate" value={rate} sx={{ height: 8, borderRadius: 4, mt: 0.5 }} />
                  </Box>
                  {b.amenities && (
                    <Stack direction="row" spacing={0.5} sx={{ flexWrap: 'wrap', mt: 2 }} useFlexGap>
                      {b.amenities.split(',').map((a) => (
                        <Chip key={a} size="small" variant="outlined" label={a.trim()} />
                      ))}
                    </Stack>
                  )}
                </CardContent>
                {isAdmin && (
                  <CardActions sx={{ justifyContent: 'flex-end' }}>
                    <Tooltip title="Edit">
                      <IconButton onClick={() => setEditing(b)}>
                        <EditIcon />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Delete">
                      <IconButton color="error" onClick={() => setDeleting(b)}>
                        <DeleteIcon />
                      </IconButton>
                    </Tooltip>
                  </CardActions>
                )}
              </Card>
            </Grid>
          );
        })}
      </Grid>

      <FormDialog
        open={Boolean(editing)}
        title={editing?.id ? 'Edit branch' : 'Add branch'}
        fields={FIELDS}
        initialValues={editing || {}}
        loading={save.isPending}
        onClose={() => setEditing(null)}
        onSubmit={(payload) => save.mutate(payload)}
        maxWidth="md"
      />
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete branch?"
        message={`This permanently deletes ${deleting?.name}. Branches with rooms or tenant history cannot be deleted — deactivate them instead.`}
        confirmLabel="Delete"
        loading={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => remove.mutate(deleting.id)}
      />
    </>
  );
}
