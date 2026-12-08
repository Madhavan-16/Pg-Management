import { useState } from 'react';
import { View } from 'react-native';
import { Card, FAB, Text } from 'react-native-paper';
import useFetch from '../api/useFetch';
import { useAuth } from '../context/AuthContext';
import { ChipSelect, EmptyState, ErrorState, Loading, Screen, StatusChip, styles } from '../components/ui';
import { fromNow, labelize } from '../utils/format';

/** Tenants see their own complaints; staff see all complaints in their branches. */
export default function ComplaintsScreen({ navigation }) {
  const { isStaff } = useAuth();
  const [status, setStatus] = useState(isStaff ? 'open' : 'all');
  const { data, loading, error, refreshing, refresh } = useFetch('/complaints', {
    size: 100,
    ...(status !== 'all' ? { status } : {}),
  });

  return (
    <View style={{ flex: 1 }}>
      <Screen refreshing={refreshing} onRefresh={refresh}>
        <ChipSelect options={['all', 'open', 'in_progress', 'resolved', 'closed']} value={status} onChange={setStatus} />
        {loading && !data ? <Loading /> : null}
        {error && !data ? <ErrorState message={error} /> : null}
        {data && !data.items.length && <EmptyState icon="check-circle-outline" title="No complaints" />}
        {data?.items.map((c) => (
          <Card key={c.id} style={styles.card} mode="contained" onPress={() => navigation.navigate('ComplaintDetail', { complaint: c })}>
            <Card.Content>
              <View style={styles.row}>
                <Text variant="titleSmall" style={{ fontWeight: '700', flex: 1 }}>
                  {c.title}
                </Text>
                <StatusChip value={c.status} />
              </View>
              <Text variant="bodySmall" style={{ color: '#6b7280', marginTop: 4 }}>
                {labelize(c.category)} · {labelize(c.priority)} priority · {fromNow(c.created_at)}
              </Text>
              {isStaff && (
                <Text variant="bodySmall" style={{ color: '#6b7280' }}>
                  {c.tenant_name}
                  {c.room_number ? ` · Room ${c.room_number}` : ''} · {c.branch_name}
                </Text>
              )}
            </Card.Content>
          </Card>
        ))}
      </Screen>
      {!isStaff && <FAB icon="plus" label="New" style={{ position: 'absolute', right: 16, bottom: 16 }} onPress={() => navigation.navigate('NewComplaint')} />}
    </View>
  );
}
