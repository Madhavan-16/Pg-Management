import { useState } from 'react';
import { View } from 'react-native';
import { Card, SegmentedButtons, Text } from 'react-native-paper';
import useFetch from '../../api/useFetch';
import { EmptyState, ErrorState, Loading, Screen, StatusChip, styles } from '../../components/ui';
import { formatDate, fromNow } from '../../utils/format';

export default function ApplicationsScreen({ navigation }) {
  const [status, setStatus] = useState('pending');
  const { data, loading, error, refreshing, refresh } = useFetch('/applications', { status, size: 50 });

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <SegmentedButtons
        value={status}
        onValueChange={setStatus}
        style={{ marginBottom: 12 }}
        buttons={[
          { value: 'pending', label: 'Pending' },
          { value: 'approved', label: 'Approved' },
          { value: 'rejected', label: 'Rejected' },
        ]}
      />
      {loading && !data ? <Loading /> : null}
      {error && !data ? <ErrorState message={error} /> : null}
      {data && !data.items.length && <EmptyState icon="account-check-outline" title={status === 'pending' ? 'No applications to review' : 'Nothing here yet'} />}
      {data?.items.map((app) => (
        <Card key={app.id} style={styles.card} mode="contained" onPress={() => navigation.navigate('ApplicationDetail', { id: app.id })}>
          <Card.Content>
            <View style={styles.row}>
              <Text style={{ flex: 1, fontWeight: '700' }}>{app.full_name}</Text>
              <StatusChip value={app.status} />
            </View>
            <Text variant="bodySmall" style={{ color: '#6b7280' }}>
              @{app.username} · {app.phone} · {app.branch_name}
            </Text>
            <Text variant="bodySmall" style={{ color: '#6b7280' }}>
              {app.occupation ? `${app.occupation} · ` : ''}
              {app.preferred_check_in_date ? `Move-in ${formatDate(app.preferred_check_in_date)} · ` : ''}
              Applied {fromNow(app.created_at)}
            </Text>
          </Card.Content>
        </Card>
      ))}
    </Screen>
  );
}
