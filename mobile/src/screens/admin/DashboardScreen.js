import { View } from 'react-native';
import { Button, Card, Icon, ProgressBar, Text } from 'react-native-paper';
import useFetch from '../../api/useFetch';
import { ErrorState, Loading, Screen, SectionTitle, StatCard, StatusChip, styles } from '../../components/ui';
import { theme } from '../../theme';
import { formatCurrency, formatMonth, fromNow } from '../../utils/format';

function RevenueBars({ trend }) {
  const max = Math.max(...trend.map((t) => Math.max(t.billed, t.collected)), 1);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 140, justifyContent: 'space-between' }}>
      {trend.map((t) => (
        <View key={t.month} style={{ alignItems: 'center', flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 110 }}>
            <View style={{ width: 10, height: (t.billed / max) * 110, backgroundColor: '#c7d2fe', borderRadius: 3, marginRight: 2 }} />
            <View style={{ width: 10, height: (t.collected / max) * 110, backgroundColor: theme.colors.primary, borderRadius: 3 }} />
          </View>
          <Text variant="labelSmall" style={{ color: '#6b7280', marginTop: 4 }}>
            {t.month.split(' ')[0]}
          </Text>
        </View>
      ))}
    </View>
  );
}

export default function DashboardScreen({ navigation }) {
  const { data, loading, error, refreshing, refresh } = useFetch('/dashboard');
  const { data: applications, refresh: refreshApplications } = useFetch('/applications/pending-count');
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorState message={error} />;

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => {
        refresh();
        refreshApplications();
      }}
    >
      {applications?.pending > 0 && (
        <Card style={[styles.card, { backgroundColor: '#eef2ff', borderColor: '#c7d2fe' }]} mode="contained" onPress={() => navigation.navigate('Applications')}>
          <Card.Content style={styles.row}>
            <Icon source="account-clock-outline" size={28} color={theme.colors.primary} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={{ fontWeight: '700' }}>
                {applications.pending} tenant application{applications.pending > 1 ? 's' : ''} waiting
              </Text>
              <Text variant="bodySmall" style={{ color: '#6b7280' }}>
                Review ID documents and approve or reject
              </Text>
            </View>
            <Icon source="chevron-right" size={24} color="#9ca3af" />
          </Card.Content>
        </Card>
      )}
      <View style={styles.grid}>
        <View style={styles.half}>
          <StatCard label="Occupancy" value={`${data.occupancy_rate}%`} caption={`${data.occupied_beds}/${data.total_beds} beds`} icon="bed" />
        </View>
        <View style={styles.half}>
          <StatCard label="Tenants" value={data.active_tenants} caption={`${data.tenants_on_notice} on notice`} icon="account-group" color="#0ea5e9" />
        </View>
        <View style={styles.half}>
          <StatCard label={`Collected ${formatMonth(data.current_month)}`} value={formatCurrency(data.collected_this_month)} icon="cash-check" color="#16a34a" />
        </View>
        <View style={styles.half}>
          <StatCard label="Dues" value={formatCurrency(data.outstanding_dues)} caption={`${data.overdue_invoices} overdue`} icon="alert-outline" color="#d97706" />
        </View>
      </View>

      <Card style={styles.card} mode="contained">
        <Card.Content>
          <Text variant="titleMedium" style={{ fontWeight: '700', marginBottom: 4 }}>
            Revenue (6 months)
          </Text>
          <Text variant="bodySmall" style={{ color: '#6b7280', marginBottom: 12 }}>
            Light: billed · Dark: collected
          </Text>
          <RevenueBars trend={data.revenue_trend} />
        </Card.Content>
      </Card>

      <SectionTitle>Branch occupancy</SectionTitle>
      <Card style={styles.card} mode="contained">
        <Card.Content>
          {data.branch_occupancy.map((b) => (
            <View key={b.branch_id} style={{ marginBottom: 12 }}>
              <View style={styles.row}>
                <Text style={{ flex: 1, fontWeight: '600' }}>{b.branch_name}</Text>
                <Text variant="bodySmall">
                  {b.occupied_beds}/{b.total_beds} · {b.occupancy_rate}%
                </Text>
              </View>
              <ProgressBar progress={b.occupancy_rate / 100} style={{ height: 8, borderRadius: 4, marginTop: 4 }} />
            </View>
          ))}
        </Card.Content>
      </Card>

      <Button mode="outlined" icon="account-check-outline" onPress={() => navigation.navigate('Applications')} style={{ marginTop: 4 }}>
        Tenant applications
      </Button>

      <SectionTitle>Open complaints ({data.open_complaints})</SectionTitle>
      {data.recent_complaints.map((c) => (
        <Card key={c.id} style={styles.card} mode="contained" onPress={() => navigation.navigate('ComplaintDetail', { complaint: c })}>
          <Card.Content>
            <View style={styles.row}>
              <Text style={{ flex: 1, fontWeight: '600' }}>{c.title}</Text>
              <StatusChip value={c.priority} />
            </View>
            <Text variant="bodySmall" style={{ color: '#6b7280' }}>
              {c.tenant_name} · {c.branch_name} · {fromNow(c.created_at)}
            </Text>
          </Card.Content>
        </Card>
      ))}
    </Screen>
  );
}
