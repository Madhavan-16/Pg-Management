import { View } from 'react-native';
import { Card, Text } from 'react-native-paper';
import useFetch from '../../api/useFetch';
import { EmptyState, ErrorState, Loading, Screen, StatusChip, styles } from '../../components/ui';
import { formatCurrency, formatDate, formatMonth } from '../../utils/format';

export default function PaymentsScreen({ navigation }) {
  const { data, loading, error, refreshing, refresh } = useFetch('/me/invoices');
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorState message={error} />;

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      {!data.length && <EmptyState icon="receipt" title="No invoices yet" />}
      {data.map((inv) => (
        <Card key={inv.id} style={styles.card} mode="contained" onPress={() => navigation.navigate('InvoiceDetail', { id: inv.id, self: true })}>
          <Card.Content>
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text variant="titleMedium" style={{ fontWeight: '700' }}>
                  {formatMonth(inv.billing_month)}
                </Text>
                <Text variant="bodySmall" style={{ color: '#6b7280' }}>
                  {inv.invoice_number} · due {formatDate(inv.due_date)}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ fontWeight: '700', marginBottom: 4 }}>{formatCurrency(inv.total_amount)}</Text>
                <StatusChip value={inv.status} />
              </View>
            </View>
            {inv.balance > 0 && inv.status !== 'cancelled' && (
              <Text variant="bodySmall" style={{ color: '#dc2626', marginTop: 6 }}>
                Balance due: {formatCurrency(inv.balance)}
              </Text>
            )}
          </Card.Content>
        </Card>
      ))}
    </Screen>
  );
}
