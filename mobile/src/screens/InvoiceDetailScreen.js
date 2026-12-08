import { useState } from 'react';
import { Alert, View } from 'react-native';
import { Button, Card, Dialog, Divider, Portal, Text, TextInput } from 'react-native-paper';
import api, { errorMessage } from '../api/client';
import useFetch from '../api/useFetch';
import { ChipSelect, ErrorState, Loading, Row, Screen, SectionTitle, StatusChip, styles } from '../components/ui';
import { ENUMS, formatCurrency, formatDate, formatMonth, labelize } from '../utils/format';

/** Shared by tenants (`self` → /me endpoint) and staff (record payments). */
export default function InvoiceDetailScreen({ route }) {
  const { id, self } = route.params;
  const { data: inv, loading, error, refreshing, refresh, reload } = useFetch(self ? `/me/invoices/${id}` : `/invoices/${id}`);
  const [paying, setPaying] = useState(false);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('upi');
  const [reference, setReference] = useState('');
  const [saving, setSaving] = useState(false);

  if (loading && !inv) return <Loading />;
  if (error && !inv) return <ErrorState message={error} />;

  const recordPayment = async () => {
    setSaving(true);
    try {
      await api.post(`/invoices/${id}/payments`, { amount: Number(amount), method, reference: reference || undefined });
      setPaying(false);
      reload();
    } catch (err) {
      Alert.alert('Payment failed', errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const canPay = !self && !['paid', 'cancelled'].includes(inv.status);

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <Card style={styles.card} mode="contained">
        <Card.Content>
          <View style={[styles.row, { marginBottom: 8 }]}>
            <View style={{ flex: 1 }}>
              <Text variant="titleLarge" style={{ fontWeight: '700' }}>
                {formatMonth(inv.billing_month)}
              </Text>
              <Text variant="bodySmall" style={{ color: '#6b7280' }}>
                {inv.invoice_number}
              </Text>
            </View>
            <StatusChip value={inv.status} compact={false} />
          </View>
          {!self && <Row label="Tenant" value={`${inv.tenant_name}${inv.room_number ? ` · ${inv.room_number}` : ''}`} />}
          <Row label="Due date" value={formatDate(inv.due_date)} />
          <Divider style={{ marginVertical: 8 }} />
          <Row label="Rent" value={formatCurrency(inv.rent_amount)} />
          <Row label="Electricity share" value={formatCurrency(inv.electricity_amount)} />
          <Row label="Parking" value={formatCurrency(inv.parking_amount)} />
          <Row label="Other charges" value={formatCurrency(inv.other_charges)} />
          <Row label="Discount" value={`- ${formatCurrency(inv.discount)}`} />
          <Divider style={{ marginVertical: 8 }} />
          <Row label="Total" value={formatCurrency(inv.total_amount)} bold />
          <Row label="Paid" value={formatCurrency(inv.paid_amount)} />
          <Row label="Balance" value={formatCurrency(inv.balance)} bold />
        </Card.Content>
      </Card>

      {canPay && (
        <Button mode="contained" icon="cash-plus" onPress={() => { setAmount(String(inv.balance)); setPaying(true); }}>
          Record payment
        </Button>
      )}

      <SectionTitle>Payments</SectionTitle>
      {inv.payments.length ? (
        inv.payments.map((p) => (
          <Card key={p.id} style={styles.card} mode="contained">
            <Card.Content style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '600' }}>{formatCurrency(p.amount)}</Text>
                <Text variant="bodySmall" style={{ color: '#6b7280' }}>
                  {labelize(p.method)}
                  {p.reference ? ` · ${p.reference}` : ''}
                </Text>
              </View>
              <Text variant="bodySmall">{formatDate(p.paid_on)}</Text>
            </Card.Content>
          </Card>
        ))
      ) : (
        <Text style={{ color: '#6b7280' }}>No payments recorded yet.</Text>
      )}

      <Portal>
        <Dialog visible={paying} onDismiss={() => setPaying(false)}>
          <Dialog.Title>Record payment</Dialog.Title>
          <Dialog.Content>
            <TextInput label="Amount" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" mode="outlined" style={{ marginBottom: 12 }} />
            <ChipSelect label="Method" options={ENUMS.paymentMethods} value={method} onChange={setMethod} />
            <TextInput label="Reference / UTR (optional)" value={reference} onChangeText={setReference} mode="outlined" />
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setPaying(false)}>Cancel</Button>
            <Button onPress={recordPayment} loading={saving} disabled={saving || !Number(amount)}>
              Save
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </Screen>
  );
}
