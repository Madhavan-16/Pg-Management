import { useState } from 'react';
import dayjs from 'dayjs';
import { Button, FormControlLabel, LinearProgress, Stack, Switch } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import api from '../../api/client';
import { useApiMutation, useApiQuery } from '../../api/hooks';
import { useAuth } from '../../auth/AuthContext';
import { useBranch } from '../../auth/BranchContext';
import PageHeader from '../../components/PageHeader';
import FormDialog from '../../components/FormDialog';
import ConfirmDialog from '../../components/ConfirmDialog';
import NoticeCard from '../../components/NoticeCard';
import EmptyState from '../../components/EmptyState';
import { ENUMS, toOptions } from '../../utils/format';

export default function Notices() {
  const { isAdmin, user } = useAuth();
  const { branchId, branches } = useBranch();
  const [includeExpired, setIncludeExpired] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const { data: notices = [], isLoading } = useApiQuery('notices', '/notices', { branch_id: branchId, include_expired: includeExpired });

  const save = useApiMutation(
    (p) => (editing?.id ? api.patch(`/notices/${editing.id}`, p) : api.post('/notices', p)),
    { invalidate: ['notices'], success: editing?.id ? 'Notice updated' : 'Notice published', onSuccess: () => setEditing(null) },
  );
  const remove = useApiMutation((id) => api.delete(`/notices/${id}`), { invalidate: ['notices'], success: 'Notice deleted', onSuccess: () => setDeleting(null) });

  const canEdit = (n) => isAdmin || (n.branch_id && n.branch_id === user.branch_id);

  const fields = [
    {
      name: 'branch_id',
      label: 'Audience',
      type: 'select',
      hidden: Boolean(editing?.id),
      required: !isAdmin,
      emptyLabel: 'All branches',
      options: branches.map((b) => ({ value: b.id, label: b.name })),
    },
    { name: 'title', label: 'Title', required: true },
    { name: 'content', label: 'Message', type: 'textarea', required: true },
    { name: 'category', label: 'Category', type: 'select', required: true, options: toOptions(ENUMS.noticeCategories), size: 6 },
    { name: 'priority', label: 'Priority', type: 'select', required: true, options: toOptions(ENUMS.noticePriorities), size: 6 },
    { name: 'expires_at', label: 'Expires at', type: 'datetime', size: 6 },
    { name: 'is_pinned', label: 'Pin to top', type: 'checkbox', size: 6 },
    { name: 'send_push', label: 'Send push notification to tenants', type: 'checkbox', hidden: Boolean(editing?.id) },
  ];

  return (
    <>
      <PageHeader
        title="Notices & Announcements"
        subtitle="Broadcast updates to tenants on web and mobile"
        actions={
          <>
            <FormControlLabel control={<Switch checked={includeExpired} onChange={(e) => setIncludeExpired(e.target.checked)} />} label="Show expired" />
            <Button
              variant="contained"
              startIcon={<AddIcon />}
              onClick={() => setEditing({ category: 'general', priority: 'normal', send_push: true, branch_id: isAdmin ? branchId : user.branch_id })}
            >
              New notice
            </Button>
          </>
        }
      />
      {isLoading && <LinearProgress />}
      {!isLoading && !notices.length && <EmptyState title="No notices" message="Publish an announcement for your tenants." />}
      <Stack spacing={2}>
        {notices.map((n) => (
          <NoticeCard
            key={n.id}
            notice={n}
            onEdit={canEdit(n) ? () => setEditing({ ...n, expires_at: n.expires_at ? dayjs(n.expires_at).format('YYYY-MM-DDTHH:mm') : '' }) : undefined}
            onDelete={canEdit(n) ? setDeleting : undefined}
          />
        ))}
      </Stack>

      <FormDialog
        open={Boolean(editing)}
        title={editing?.id ? 'Edit notice' : 'Publish notice'}
        fields={fields}
        initialValues={editing || {}}
        loading={save.isPending}
        onClose={() => setEditing(null)}
        onSubmit={(p) => save.mutate(p)}
        submitLabel={editing?.id ? 'Save' : 'Publish'}
      />
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete notice?"
        message={`"${deleting?.title}" will be removed for all tenants.`}
        confirmLabel="Delete"
        loading={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => remove.mutate(deleting.id)}
      />
    </>
  );
}
