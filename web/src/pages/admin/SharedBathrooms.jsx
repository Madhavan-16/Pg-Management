import { useMemo, useState } from 'react';
import { Box, Button, Card, CardContent, Chip, Grid, IconButton, Stack, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/EditOutlined';
import DeleteIcon from '@mui/icons-material/DeleteOutlined';
import api from '../../api/client';
import { useApiMutation, useApiQuery } from '../../api/hooks';
import FormDialog from '../../components/FormDialog';
import ConfirmDialog from '../../components/ConfirmDialog';
import { placeLabel } from '../../utils/format';

export default function SharedBathrooms({ branchId, branches }) {
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState({});
  const [deleting, setDeleting] = useState(null);
  const { data: rooms = [] } = useApiQuery('rooms', '/rooms', { branch_id: branchId });
  const { data: areas = [] } = useApiQuery('shared-areas', '/shared-areas', { branch_id: branchId });

  const branch = draft.branch_id || editing?.branch_id || branchId || branches[0]?.id || '';
  const branchRooms = rooms.filter((room) => String(room.branch_id) === String(branch));
  const selectedRoom = branchRooms.find((room) => String(room.id) === String(draft.room_id ?? ''));
  const roomOptions = branchRooms
    .filter((room) => !room.is_hall)
    .map((room) => ({ value: String(room.id), label: `Floor ${room.floor} · ${placeLabel(room)}` }));
  const hallOptions = branchRooms
    .filter((room) => room.is_hall && (!selectedRoom || room.floor === selectedRoom.floor))
    .map((room) => ({ value: String(room.id), label: `Floor ${room.floor} · ${placeLabel(room)}` }));

  const fields = useMemo(
    () => [
      {
        name: 'branch_id',
        label: 'Branch',
        type: 'select',
        required: true,
        disabled: Boolean(editing?.id),
        options: branches.map((b) => ({ value: String(b.id), label: b.name })),
      },
      { name: 'room_id', label: 'Room', type: 'select', required: true, options: roomOptions, size: 6 },
      {
        name: 'hall_id',
        label: 'Hall',
        type: 'select',
        required: true,
        options: hallOptions,
        size: 6,
        helperText: selectedRoom && !hallOptions.length
          ? `No hall on floor ${selectedRoom.floor}. Add one and tick “This is a hall”.`
          : 'Only halls on the same floor are listed',
      },
      { name: 'name', label: 'Bathroom name', size: 6, helperText: 'Filled in from the room and hall if you leave this blank' },
      { name: 'meter_number', label: 'Bathroom meter no.', size: 6 },
      { name: 'description', label: 'Notes', type: 'textarea' },
    ],
    [branches, editing, roomOptions, hallOptions, selectedRoom],
  );

  const save = useApiMutation(
    (payload) => (payload.id ? api.patch(`/shared-areas/${payload.id}`, payload) : api.post('/shared-areas', payload)),
    { invalidate: ['shared-areas', 'rooms', 'electricity'], success: 'Room linked to hall', onSuccess: () => setEditing(null) },
  );
  const remove = useApiMutation((id) => api.delete(`/shared-areas/${id}`), {
    invalidate: ['shared-areas', 'rooms', 'electricity'],
    success: 'Link removed',
    onSuccess: () => setDeleting(null),
  });

  const openCreate = () => {
    const start = { branch_id: String(branchId || branches[0]?.id || ''), room_id: '', hall_id: '' };
    setDraft(start);
    setEditing(start);
  };

  const openEdit = (area) => {
    const start = {
      id: area.id,
      branch_id: String(area.branch_id),
      room_id: area.room_id ? String(area.room_id) : '',
      hall_id: area.hall_id ? String(area.hall_id) : '',
      name: area.name,
      meter_number: area.meter_number || '',
      description: area.description || '',
    };
    setDraft(start);
    setEditing(start);
  };

  return (
    <Box sx={{ mb: 3 }}>
      <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', mb: 1, gap: 1 }}>
        <Box>
          <Typography variant="subtitle2">Shared bathrooms</Typography>
          <Typography variant="caption" color="text.secondary">
            Link one hall to the room on the same floor that it shares a bathroom with. The bathroom meter is split across both.
          </Typography>
        </Box>
        <Button variant="outlined" startIcon={<AddIcon />} disabled={!branches.length} onClick={openCreate} sx={{ flexShrink: 0 }}>
          Link room & hall
        </Button>
      </Stack>

      {!areas.length && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          No hall is linked yet. Add the hall, tick “This is a hall”, then link it to its room.
        </Typography>
      )}

      <Grid container spacing={2}>
        {areas.map((area) => {
          const room = area.rooms.find((item) => !item.is_hall);
          const hall = area.rooms.find((item) => item.is_hall);
          return (
            <Grid key={area.id} size={{ xs: 12, md: 6 }}>
              <Card variant="outlined">
                <CardContent>
                  <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <Box>
                      <Typography variant="subtitle1">{area.name}</Typography>
                      <Typography variant="body2" color="text.secondary">
                        Floor {room?.floor ?? hall?.floor ?? '—'}
                        {area.meter_number ? ` · Meter ${area.meter_number}` : ''}
                        {` · ${area.occupant_count} occupant${area.occupant_count === 1 ? '' : 's'}`}
                      </Typography>
                    </Box>
                    <Stack direction="row">
                      <IconButton size="small" onClick={() => openEdit(area)}>
                        <EditIcon fontSize="small" />
                      </IconButton>
                      <IconButton size="small" color="error" onClick={() => setDeleting(area)}>
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </Stack>
                  </Stack>
                  <Stack direction="row" spacing={1} useFlexGap sx={{ mt: 1.5, alignItems: 'center', flexWrap: 'wrap' }}>
                    <Chip size="small" label={placeLabel(room)} />
                    <Typography variant="caption" color="text.secondary">
                      shares bathroom with
                    </Typography>
                    <Chip size="small" color="primary" variant="outlined" label={placeLabel(hall)} />
                  </Stack>
                </CardContent>
              </Card>
            </Grid>
          );
        })}
      </Grid>

      <FormDialog
        open={Boolean(editing)}
        title={editing?.id ? 'Edit bathroom link' : 'Link a room with a hall'}
        fields={fields}
        initialValues={editing || {}}
        loading={save.isPending}
        onClose={() => setEditing(null)}
        onValuesChange={(next, _prev, name) => {
          let updated = next;
          if (name === 'branch_id') updated = { ...next, room_id: '', hall_id: '' };
          if (name === 'room_id') {
            const room = rooms.find((item) => String(item.id) === String(next.room_id));
            const hall = rooms.find((item) => String(item.id) === String(next.hall_id));
            if (room && hall && room.floor !== hall.floor) updated = { ...next, hall_id: '' };
          }
          setDraft(updated);
          return updated;
        }}
        onSubmit={(payload) => {
          const room = rooms.find((item) => String(item.id) === String(payload.room_id));
          const hall = rooms.find((item) => String(item.id) === String(payload.hall_id));
          const body = {
            name: payload.name || `Bathroom - ${placeLabel(room)} & ${placeLabel(hall)}`,
            meter_number: payload.meter_number,
            description: payload.description,
            room_ids: [Number(payload.room_id), Number(payload.hall_id)],
          };
          if (editing?.id) save.mutate({ id: editing.id, ...body });
          else save.mutate({ ...body, branch_id: Number(payload.branch_id) });
        }}
      />
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Remove this link?"
        message={`${deleting?.name || 'This bathroom'} will no longer be shared. Meter readings for it are deleted too.`}
        confirmLabel="Remove"
        loading={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => remove.mutate(deleting.id)}
      />
    </Box>
  );
}
