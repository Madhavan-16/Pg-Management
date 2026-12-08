import { useState } from 'react';
import { View } from 'react-native';
import { Card, Searchbar, Text } from 'react-native-paper';
import dayjs from 'dayjs';
import useFetch from '../../api/useFetch';
import { ChipSelect, EmptyState, ErrorState, Loading, Screen, StatusChip, styles } from '../../components/ui';
import { formatCurrency, formatDate } from '../../utils/format';

export default function RentScreen({ navigation }) {
  const [status, setStatus] = useState('overdue');
  const [search, setSearch] = useState('');
  const { data, loading, error, refreshing, refresh } = useFetch('/invoices', {
    size: 100,
    status: status === 'all' ? undefined : status,
    month: status === 'all' ? dayjs().format('YYYY-MM') : undefined,
    search: search || undefined,
  });

  const outstanding = data?.items.reduce((sum, i) => sum + (i.status === 'cancelled' ? 0 : i.balance), 0) || 0;

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <Searchbar placeholder="Search tenant or invoice" value={search} onChangeText={setSearch} style={{ marginBottom: 12, backgroundColor: '#fff' }} />
      <ChipSelect options={['overdue', 'pending', 'partially_paid', 'paid', 'all']} value={status} onChange={setStatus} />
      {status === 'all' && (
        <Text variant="bodySmall" style={{ color: '#6b7280', marginBottom: 8 }}>
          Showing {dayjs().format('MMMM YYYY')}
        </Text>
      )}
      {data && data.items.length > 0 && status !== 'paid' && (
        <Text style={{ marginBottom: 12, fontWeight: '600' }}>Outstanding in list: {formatCurrency(outstanding)}</Text>
      )}
      {loading && !data ? <Loading /> : null}
      {error && !data ? <ErrorState message={error} /> : null}
      {data && !data.items.length && <EmptyState icon="cash-check" title="Nothing here" />}
      {data?.items.map((inv) => (
        <Card key={inv.id} style={styles.card} mode="contained" onPress={() => navigation.navigate('InvoiceDetail', { id: inv.id })}>
          <Card.Content style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700' }}>{inv.tenant_name}</Text>
              <Text variant="bodySmall" style={{ color: '#6b7280' }}>
                {inv.room_number ? `Room ${inv.room_number} · ` : ''}
                {inv.branch_name}
              </Text>
              <Text variant="bodySmall" style={{ color: '#6b7280' }}>
                {inv.invoice_number} · due {formatDate(inv.due_date)}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ fontWeight: '700', marginBottom: 4 }}>{formatCurrency(inv.balance > 0 ? inv.balance : inv.total_amount)}</Text>
              <StatusChip value={inv.status} />
            </View>
          </Card.Content>
        </Card>
      ))}
    </Screen>
  );
}
