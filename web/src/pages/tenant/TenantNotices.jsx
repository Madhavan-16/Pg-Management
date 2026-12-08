import { LinearProgress, Stack } from '@mui/material';
import { useApiQuery } from '../../api/hooks';
import PageHeader from '../../components/PageHeader';
import NoticeCard from '../../components/NoticeCard';
import EmptyState from '../../components/EmptyState';

export default function TenantNotices() {
  const { data = [], isLoading } = useApiQuery('notices', '/notices');
  return (
    <>
      <PageHeader title="Notices" subtitle="Announcements from your PG management" />
      {isLoading && <LinearProgress />}
      {!isLoading && !data.length && <EmptyState title="No notices right now" />}
      <Stack spacing={2}>
        {data.map((n) => (
          <NoticeCard key={n.id} notice={n} />
        ))}
      </Stack>
    </>
  );
}
