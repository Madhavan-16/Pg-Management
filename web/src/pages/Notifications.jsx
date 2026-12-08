import { Button, Card, LinearProgress, List, ListItemButton, ListItemText, Typography } from '@mui/material';
import api from '../api/client';
import { useApiMutation, useApiQuery } from '../api/hooks';
import PageHeader from '../components/PageHeader';
import EmptyState from '../components/EmptyState';
import { fromNow } from '../utils/format';

export default function Notifications() {
  const { data = [], isLoading } = useApiQuery('notifications', '/notifications', { limit: 100 });
  const invalidate = ['notifications', 'notifications-count'];
  const markRead = useApiMutation((id) => api.post(`/notifications/${id}/read`), { invalidate });
  const markAll = useApiMutation(() => api.post('/notifications/read-all'), { invalidate, success: 'All caught up' });

  return (
    <>
      <PageHeader
        title="Notifications"
        actions={
          <Button onClick={() => markAll.mutate()} disabled={!data.some((n) => !n.is_read)}>
            Mark all as read
          </Button>
        }
      />
      <Card>
        {isLoading && <LinearProgress />}
        {!isLoading && !data.length && <EmptyState title="No notifications" />}
        <List disablePadding>
          {data.map((n) => (
            <ListItemButton
              key={n.id}
              divider
              onClick={() => !n.is_read && markRead.mutate(n.id)}
              sx={{ bgcolor: n.is_read ? 'transparent' : 'rgba(79,70,229,0.06)' }}
            >
              <ListItemText
                primary={<Typography sx={{ fontWeight: n.is_read ? 400 : 700 }}>{n.title}</Typography>}
                secondary={`${n.body} · ${fromNow(n.created_at)}`}
              />
            </ListItemButton>
          ))}
        </List>
      </Card>
    </>
  );
}
