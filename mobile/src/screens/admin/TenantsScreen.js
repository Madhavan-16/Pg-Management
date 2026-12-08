import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Avatar, Card, Searchbar, Text } from 'react-native-paper';
import useFetch from '../../api/useFetch';
import { ChipSelect, EmptyState, ErrorState, Loading, Screen, StatusChip, styles } from '../../components/ui';
import { formatCurrency } from '../../utils/format';

export default function TenantsScreen({ navigation }) {
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('active');

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query), 350);
    return () => clearTimeout(timer);
  }, [query]);

  const { data, loading, error, refreshing, refresh } = useFetch('/tenants', {
    size: 100,
    search: search || undefined,
    status: status === 'all' ? undefined : status,
  });

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <Searchbar placeholder="Search name, phone, email" value={query} onChangeText={setQuery} style={{ marginBottom: 12, backgroundColor: '#fff' }} />
      <ChipSelect options={['active', 'notice_period', 'vacated', 'all']} value={status} onChange={setStatus} />
      {loading && !data ? <Loading /> : null}
      {error && !data ? <ErrorState message={error} /> : null}
      {data && !data.items.length && <EmptyState icon="account-search" title="No tenants found" />}
      {data?.items.map((t) => (
        <Card key={t.id} style={styles.card} mode="contained" onPress={() => navigation.navigate('TenantDetail', { tenant: t })}>
          <Card.Content style={styles.row}>
            <Avatar.Text size={40} label={t.full_name[0]} style={{ marginRight: 12 }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700' }}>{t.full_name}</Text>
              <Text variant="bodySmall" style={{ color: '#6b7280' }}>
                {t.room_number ? `Room ${t.room_number}-${t.bed_label}` : 'Unallocated'} · {t.branch_name}
              </Text>
              <Text variant="bodySmall" style={{ color: '#6b7280' }}>
                {t.phone} · {formatCurrency(t.monthly_rent)}/mo
              </Text>
            </View>
            <StatusChip value={t.status} />
          </Card.Content>
        </Card>
      ))}
      {data && data.total > data.items.length && (
        <Text style={{ textAlign: 'center', color: '#6b7280' }}>Showing {data.items.length} of {data.total}. Refine your search.</Text>
      )}
    </Screen>
  );
}
