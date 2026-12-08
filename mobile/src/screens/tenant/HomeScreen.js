import { View } from 'react-native';
import { Button, Card, Chip, Text } from 'react-native-paper';
import useFetch from '../../api/useFetch';
import { ErrorState, Loading, Row, Screen, SectionTitle, StatCard, StatusChip, styles } from '../../components/ui';
import { theme } from '../../theme';
import { formatCurrency, formatDate, formatMonth, labelize } from '../../utils/format';
import NoticeItem from '../../components/NoticeItem';

export default function HomeScreen({ navigation }) {
  const { data, loading, error, refreshing, refresh } = useFetch('/me/dashboard');
  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorState message={error} />;
  const { tenant, current_invoice: invoice } = data;

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <Text variant="headlineSmall" style={{ fontWeight: '700' }}>
        Hi, {tenant.full_name.split(' ')[0]} 👋
      </Text>
      <Text style={{ color: '#6b7280', marginBottom: 16 }}>{tenant.branch_name}</Text>

      <View style={styles.grid}>
        <View style={styles.half}>
          <StatCard label="Room / Bed" value={tenant.room_number ? `${tenant.room_number}-${tenant.bed_label}` : '—'} icon="bed" />
        </View>
        <View style={styles.half}>
          <StatCard label="Open requests" value={data.open_complaints} icon="alert-circle-outline" color="#d97706" />
        </View>
      </View>
      <StatCard
        label="Outstanding balance"
        value={formatCurrency(data.outstanding_balance)}
        caption={data.outstanding_balance > 0 ? 'Please clear your dues on time' : 'All dues cleared 🎉'}
        icon="wallet-outline"
        color={data.outstanding_balance > 0 ? theme.colors.error : '#16a34a'}
      />

      <SectionTitle right={<Button compact onPress={() => navigation.navigate('Payments')}>View all</Button>}>Latest invoice</SectionTitle>
      {invoice ? (
        <Card style={styles.card} mode="contained" onPress={() => navigation.navigate('InvoiceDetail', { id: invoice.id, self: true })}>
          <Card.Content>
            <View style={[styles.row, { marginBottom: 8 }]}>
              <Text variant="titleMedium" style={{ flex: 1, fontWeight: '700' }}>
                {formatMonth(invoice.billing_month)}
              </Text>
              <StatusChip value={invoice.status} />
            </View>
            <Row label="Rent" value={formatCurrency(invoice.rent_amount)} />
            <Row label="Electricity" value={formatCurrency(invoice.electricity_amount)} />
            <Row label="Parking" value={formatCurrency(invoice.parking_amount)} />
            <Row label={`Total · due ${formatDate(invoice.due_date)}`} value={formatCurrency(invoice.total_amount)} bold />
          </Card.Content>
        </Card>
      ) : (
        <Text style={{ color: '#6b7280' }}>No invoices yet.</Text>
      )}

      <SectionTitle>My stay</SectionTitle>
      <Card style={styles.card} mode="contained">
        <Card.Content>
          <Row label="Monthly rent" value={formatCurrency(tenant.monthly_rent)} />
          <Row label="Security deposit" value={formatCurrency(tenant.security_deposit)} />
          <Row label="Check-in" value={formatDate(tenant.check_in_date)} />
          <Row label="Status" value={labelize(tenant.status)} />
          {data.vehicles.length > 0 && (
            <View style={[styles.chipWrap, { marginTop: 8 }]}>
              {data.vehicles.map((v) => (
                <Chip key={v.id} icon={v.vehicle_type === 'four_wheeler' ? 'car' : 'motorbike'} style={{ marginRight: 6, marginBottom: 6 }}>
                  {v.registration_number}
                  {v.parking_slot ? ` · ${v.parking_slot}` : ''}
                </Chip>
              ))}
            </View>
          )}
        </Card.Content>
      </Card>

      <SectionTitle right={<Button compact onPress={() => navigation.navigate('Notices')}>All</Button>}>Notices</SectionTitle>
      {data.latest_notices.map((n) => (
        <NoticeItem key={n.id} notice={n} />
      ))}
      {!data.latest_notices.length && <Text style={{ color: '#6b7280' }}>No notices right now.</Text>}
    </Screen>
  );
}
