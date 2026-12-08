import { useState } from 'react';
import { Button, Card, CardContent, LinearProgress, Stack, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import api from '../../api/client';
import { useApiMutation, useApiQuery } from '../../api/hooks';
import PageHeader from '../../components/PageHeader';
import FormDialog from '../../components/FormDialog';
import StatusChip from '../../components/StatusChip';
import EmptyState from '../../components/EmptyState';
import { ENUMS, formatDateTime, labelize, toOptions } from '../../utils/format';

export default function MyComplaints() {
  const [open, setOpen] = useState(false);
  const { data, isLoading } = useApiQuery('complaints', '/complaints', { size: 100 });
  const invalidate = ['complaints', 'me-dashboard'];
  const create = useApiMutation((p) => api.post('/complaints', p), { invalidate, success: 'Complaint submitted', onSuccess: () => setOpen(false) });
  const withdraw = useApiMutation((id) => api.delete(`/complaints/${id}`), { invalidate, success: 'Complaint withdrawn' });
  const items = data?.items || [];

  return (
    <>
      <PageHeader
        title="Complaints"
        subtitle="Report issues and track their resolution"
        actions={
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setOpen(true)}>
            Raise complaint
          </Button>
        }
      />
      {isLoading && <LinearProgress />}
      {!isLoading && !items.length && <EmptyState title="No complaints" message="Everything working well? Great!" />}
      <Stack spacing={2}>
        {items.map((c) => (
          <Card key={c.id}>
            <CardContent>
              <Stack direction="row" spacing={1} sx={{ justifyContent: 'space-between' }}>
                <div>
                  <Typography sx={{ fontWeight: 700 }}>{c.title}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {labelize(c.category)} · {formatDateTime(c.created_at)}
                  </Typography>
                </div>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
                  <StatusChip value={c.priority} />
                  <StatusChip value={c.status} />
                </Stack>
              </Stack>
              <Typography variant="body2" sx={{ mt: 1, whiteSpace: 'pre-wrap' }}>
                {c.description}
              </Typography>
              {c.resolution_notes && (
                <Typography variant="body2" sx={{ mt: 1, p: 1.5, bgcolor: 'success.50', borderRadius: 1, border: '1px solid', borderColor: 'success.light' }}>
                  <b>Update from management:</b> {c.resolution_notes}
                </Typography>
              )}
              {c.status === 'open' && (
                <Button size="small" color="error" sx={{ mt: 1 }} onClick={() => withdraw.mutate(c.id)}>
                  Withdraw
                </Button>
              )}
            </CardContent>
          </Card>
        ))}
      </Stack>
      <FormDialog
        open={open}
        title="Raise a complaint"
        fields={[
          { name: 'category', label: 'Category', type: 'select', required: true, options: toOptions(ENUMS.complaintCategories), size: 6 },
          { name: 'priority', label: 'Priority', type: 'select', required: true, options: toOptions(ENUMS.complaintPriorities), size: 6 },
          { name: 'title', label: 'Title', required: true },
          { name: 'description', label: 'Describe the issue', type: 'textarea', required: true },
        ]}
        initialValues={{ category: 'other', priority: 'medium' }}
        loading={create.isPending}
        onClose={() => setOpen(false)}
        onSubmit={(p) => create.mutate(p)}
        submitLabel="Submit"
      />
    </>
  );
}
