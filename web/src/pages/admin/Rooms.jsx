import { useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  FormControlLabel,
  Grid,
  IconButton,
  LinearProgress,
  Menu,
  MenuItem,
  Stack,
  Switch,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/EditOutlined';
import DeleteIcon from '@mui/icons-material/DeleteOutlined';
import AcUnitIcon from '@mui/icons-material/AcUnit';
import BathtubIcon from '@mui/icons-material/BathtubOutlined';
import api from '../../api/client';
import { useApiMutation, useApiQuery } from '../../api/hooks';
import { useBranch } from '../../auth/BranchContext';
import PageHeader from '../../components/PageHeader';
import FormDialog from '../../components/FormDialog';
import ConfirmDialog from '../../components/ConfirmDialog';
import EmptyState from '../../components/EmptyState';
import SharedBathrooms from './SharedBathrooms';
import { formatCurrency, labelize, placeLabel, sharingLabel } from '../../utils/format';

const BED_COLORS = { available: 'success', occupied: 'primary', maintenance: 'default' };

export default function Rooms() {
  const { branchId, branches } = useBranch();
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [bedMenu, setBedMenu] = useState(null);
  const { data: rooms = [], isLoading } = useApiQuery('rooms', '/rooms', { branch_id: branchId, only_available: onlyAvailable });

  const fields = useMemo(
    () => [
      {
        name: 'branch_id',
        label: 'Branch',
        type: 'select',
        required: true,
        disabled: Boolean(editing?.id),
        options: branches.map((b) => ({ value: b.id, label: b.name })),
      },
      { name: 'room_number', label: 'Number', required: true, size: 6, helperText: 'Room number, or the hall name' },
      { name: 'floor', label: 'Floor', type: 'number', size: 6 },
      {
        name: 'capacity',
        label: 'Beds (sharing)',
        type: 'number',
        required: true,
        min: 1,
        size: 6,
        helperText: 'e.g. 2 for 2-sharing. Beds are created automatically',
      },
      { name: 'rent_per_bed', label: 'Rent per bed / month (₹)', type: 'number', required: true, size: 6 },
      { name: 'meter_number', label: 'Electricity meter no.', size: 6 },
      {
        name: 'is_hall',
        label: 'This is a hall',
        type: 'checkbox',
        size: 6,
        helperText: 'Link it afterwards to the one room on this floor that shares its bathroom',
      },
      { name: 'has_ac', label: 'Air conditioned', type: 'checkbox', size: 6 },
      { name: 'has_attached_bathroom', label: 'Attached bathroom', type: 'checkbox', size: 6 },
      { name: 'description', label: 'Notes', type: 'textarea' },
    ],
    [branches, editing],
  );

  const save = useApiMutation(
    (payload) => (editing?.id ? api.patch(`/rooms/${editing.id}`, payload) : api.post('/rooms', payload)),
    { invalidate: ['rooms', 'branches', 'dashboard'], success: 'Room saved', onSuccess: () => setEditing(null) },
  );
  const remove = useApiMutation((id) => api.delete(`/rooms/${id}`), {
    invalidate: ['rooms', 'branches'],
    success: 'Room deleted',
    onSuccess: () => setDeleting(null),
  });
  const updateBed = useApiMutation(({ id, status }) => api.patch(`/beds/${id}`, { status }), {
    invalidate: ['rooms', 'dashboard'],
    success: 'Bed updated',
  });

  const floors = rooms.reduce((acc, room) => {
    const key = `${room.branch_name} · Floor ${room.floor}`;
    (acc[key] ||= []).push(room);
    return acc;
  }, {});

  return (
    <>
      <PageHeader
        title="Rooms & Beds"
        subtitle="Rooms, halls, and the bathroom a hall shares with one room"
        actions={
          <>
            <FormControlLabel control={<Switch checked={onlyAvailable} onChange={(e) => setOnlyAvailable(e.target.checked)} />} label="Only with free beds" />
            <Button
              variant="contained"
              startIcon={<AddIcon />}
              disabled={!branches.length}
              onClick={() => setEditing({ branch_id: branchId || branches[0]?.id, capacity: 2, floor: 0, is_hall: false })}
            >
              Add room or hall
            </Button>
          </>
        }
      />
      <Stack direction="row" spacing={1} sx={{ mb: 2 }}>
        {Object.entries(BED_COLORS).map(([status, color]) => (
          <Chip key={status} size="small" color={color} label={labelize(status)} variant={color === 'default' ? 'outlined' : 'filled'} />
        ))}
        <Typography variant="caption" color="text.secondary" sx={{ alignSelf: 'center' }}>
          Click a free bed to mark it under maintenance
        </Typography>
      </Stack>
      <SharedBathrooms branchId={branchId} branches={branches} />
      {isLoading && <LinearProgress />}
      {!isLoading && !rooms.length && <EmptyState title="No rooms found" message={branches.length ? 'Add rooms to this branch.' : 'Create a branch first.'} />}

      {Object.entries(floors).map(([floor, floorRooms]) => (
        <Box key={floor} sx={{ mb: 3 }}>
          <Box
            sx={{
              mb: 1.5,
              px: 2,
              py: 1.25,
              borderRadius: 2,
              color: '#fff',
              background: 'linear-gradient(90deg, #4f46e5 0%, #6366f1 100%)',
            }}
          >
            <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
              {floor}
            </Typography>
          </Box>
          <Grid container spacing={2}>
            {floorRooms.map((room) => (
              <Grid key={room.id} size={{ xs: 12, sm: 6, lg: 4, xl: 3 }}>
                <Card sx={{ height: '100%', opacity: room.is_active ? 1 : 0.55 }}>
                  <CardContent>
                    <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <Box>
                        <Typography variant="h6">{placeLabel(room)}</Typography>
                        <Typography variant="body2" color="text.secondary">
                          {sharingLabel(room.capacity)} · {formatCurrency(room.rent_per_bed)}/bed
                        </Typography>
                      </Box>
                      <Stack direction="row">
                        <IconButton size="small" onClick={() => setEditing(room)}>
                          <EditIcon fontSize="small" />
                        </IconButton>
                        <IconButton size="small" color="error" onClick={() => setDeleting(room)}>
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </Stack>
                    </Stack>
                    <Stack direction="row" spacing={1} sx={{ color: 'text.secondary', my: 1 }} >
                      {room.has_ac && (
                        <Tooltip title="AC">
                          <AcUnitIcon fontSize="small" />
                        </Tooltip>
                      )}
                      {room.has_attached_bathroom && (
                        <Tooltip title="Attached bathroom">
                          <BathtubIcon fontSize="small" />
                        </Tooltip>
                      )}
                      <Typography variant="caption">
                        {room.occupied_beds}/{room.capacity} occupied
                      </Typography>
                    </Stack>
                    {room.bathroom_partner && (
                      <Chip
                        size="small"
                        variant="outlined"
                        icon={<BathtubIcon />}
                        label={`Shares bathroom with ${room.bathroom_partner}`}
                        sx={{ mb: 1 }}
                      />
                    )}
                    <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
                      {room.beds.map((bed) => (
                        <Tooltip key={bed.id} title={bed.tenant_name || labelize(bed.status)}>
                          <Chip
                            label={`Bed ${bed.bed_label}`}
                            color={BED_COLORS[bed.status]}
                            variant={bed.status === 'maintenance' ? 'outlined' : 'filled'}
                            onClick={bed.status !== 'occupied' ? (e) => setBedMenu({ anchor: e.currentTarget, bed }) : undefined}
                          />
                        </Tooltip>
                      ))}
                    </Stack>
                  </CardContent>
                </Card>
              </Grid>
            ))}
          </Grid>
        </Box>
      ))}

      <Menu anchorEl={bedMenu?.anchor} open={Boolean(bedMenu)} onClose={() => setBedMenu(null)}>
        {bedMenu?.bed.status === 'available' ? (
          <MenuItem onClick={() => { updateBed.mutate({ id: bedMenu.bed.id, status: 'maintenance' }); setBedMenu(null); }}>
            Mark under maintenance
          </MenuItem>
        ) : (
          <MenuItem onClick={() => { updateBed.mutate({ id: bedMenu.bed.id, status: 'available' }); setBedMenu(null); }}>
            Mark available
          </MenuItem>
        )}
      </Menu>

      <FormDialog
        open={Boolean(editing)}
        title={editing?.id ? `Edit ${placeLabel(editing)}` : 'Add room or hall'}
        fields={fields}
        initialValues={editing || {}}
        loading={save.isPending}
        onClose={() => setEditing(null)}
        onSubmit={(payload) => {
          if (editing?.id) delete payload.branch_id;
          save.mutate(payload);
        }}
      >
        {editing?.id && (
          <Alert severity="info" sx={{ mt: 2 }}>
            Reducing capacity removes free beds only. Occupied beds are never removed.
          </Alert>
        )}
      </FormDialog>
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete room?"
        message={`${placeLabel(deleting)} and its beds will be removed. Occupied beds, and a bathroom link, have to be cleared first.`}
        confirmLabel="Delete"
        loading={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => remove.mutate(deleting.id)}
      />
    </>
  );
}
