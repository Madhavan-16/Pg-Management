import { useLayoutEffect } from 'react';
import { Button, List } from 'react-native-paper';
import api from '../api/client';
import useFetch from '../api/useFetch';
import { EmptyState, ErrorState, Loading, Screen } from '../components/ui';
import { fromNow } from '../utils/format';

const ICONS = { invoice: 'receipt', payment: 'cash-check', complaint: 'alert-circle-outline', notice: 'bullhorn-outline' };

export default function NotificationsScreen({ navigation }) {
  const { data, loading, error, refreshing, refresh, reload } = useFetch('/notifications', { limit: 100 });

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <Button compact onPress={async () => { await api.post('/notifications/read-all'); reload(); }}>
          Read all
        </Button>
      ),
    });
  }, [navigation, reload]);

  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorState message={error} />;

  return (
    <Screen refreshing={refreshing} onRefresh={refresh} contentStyle={{ padding: 0 }}>
      {!data.length && <EmptyState icon="bell-outline" title="No notifications" />}
      {data.map((n) => (
        <List.Item
          key={n.id}
          title={n.title}
          description={`${n.body}\n${fromNow(n.created_at)}`}
          descriptionNumberOfLines={4}
          titleStyle={{ fontWeight: n.is_read ? '400' : '700' }}
          style={{ backgroundColor: n.is_read ? '#fff' : '#eef2ff', borderBottomWidth: 1, borderBottomColor: '#e5e7eb' }}
          left={(props) => <List.Icon {...props} icon={ICONS[n.type] || 'bell-outline'} />}
          onPress={async () => {
            if (!n.is_read) {
              await api.post(`/notifications/${n.id}/read`);
              reload();
            }
          }}
        />
      ))}
    </Screen>
  );
}
