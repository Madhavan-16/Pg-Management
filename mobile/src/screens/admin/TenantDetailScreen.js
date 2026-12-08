import { useState } from 'react';
import { Linking, View } from 'react-native';
import { Button, Card, Text } from 'react-native-paper';
import useFetch from '../../api/useFetch';
import { DocumentList, DocumentUploader } from '../../components/Documents';
import { Row, Screen, SectionTitle, StatusChip, styles } from '../../components/ui';
import { formatCurrency, formatDate, formatMonth } from '../../utils/format';

export default function TenantDetailScreen({ route, navigation }) {
  const { tenant } = route.params;
  const { data: invoices, refreshing, refresh } = useFetch('/invoices', { tenant_id: tenant.id, size: 12 });
  const { data: documents, reload: reloadDocuments } = useFetch(`/tenants/${tenant.id}/documents`);
  const [showUpload, setShowUpload] = useState(false);

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => {
        refresh();
        reloadDocuments();
      }}
    >
      <Card style={styles.card} mode="contained">
        <Card.Content>
          <View style={[styles.row, { marginBottom: 8 }]}>
            <Text variant="titleLarge" style={{ fontWeight: '700', flex: 1 }}>
              {tenant.full_name}
            </Text>
            <StatusChip value={tenant.status} compact={false} />
          </View>
          <Row label="Branch" value={tenant.branch_name} />
          <Row label="Room / Bed" value={tenant.room_number ? `${tenant.room_number}-${tenant.bed_label}` : 'Unallocated'} />
          <Row label="Monthly rent" value={formatCurrency(tenant.monthly_rent)} />
          <Row label="Deposit" value={formatCurrency(tenant.security_deposit)} />
          <Row label="Check-in" value={formatDate(tenant.check_in_date)} />
          {tenant.notice_date && <Row label="Notice given" value={formatDate(tenant.notice_date)} />}
          {tenant.check_out_date && <Row label="Check-out" value={formatDate(tenant.check_out_date)} />}
          <Row label="Email" value={tenant.email} />
          <Row label="Occupation" value={tenant.occupation || '—'} />
          <Row label="ID proof" value={tenant.id_proof_type ? `${tenant.id_proof_type} · ${tenant.id_proof_number || ''}` : '—'} />
          <Row label="Emergency contact" value={tenant.emergency_contact_name ? `${tenant.emergency_contact_name} (${tenant.emergency_contact_phone || '—'})` : '—'} />
        </Card.Content>
        <Card.Actions>
          <Button icon="phone" onPress={() => Linking.openURL(`tel:${tenant.phone}`)}>
            Call
          </Button>
          <Button icon="whatsapp" onPress={() => Linking.openURL(`https://wa.me/${String(tenant.phone).replace(/\D/g, '')}`)}>
            WhatsApp
          </Button>
        </Card.Actions>
      </Card>

      <SectionTitle right={<Button compact icon={showUpload ? 'close' : 'upload'} onPress={() => setShowUpload(!showUpload)}>{showUpload ? 'Close' : 'Upload'}</Button>}>
        ID documents
      </SectionTitle>
      {showUpload && (
        <DocumentUploader
          uploadUrl={`/tenants/${tenant.id}/documents`}
          onUploaded={() => {
            setShowUpload(false);
            reloadDocuments();
          }}
        />
      )}
      {documents && <DocumentList documents={documents} staff onChanged={reloadDocuments} />}

      <SectionTitle>Invoices</SectionTitle>
      {invoices?.items.map((inv) => (
        <Card key={inv.id} style={styles.card} mode="contained" onPress={() => navigation.navigate('InvoiceDetail', { id: inv.id })}>
          <Card.Content style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '600' }}>{formatMonth(inv.billing_month)}</Text>
              <Text variant="bodySmall" style={{ color: '#6b7280' }}>
                Total {formatCurrency(inv.total_amount)} · Balance {formatCurrency(inv.balance)}
              </Text>
            </View>
            <StatusChip value={inv.status} />
          </Card.Content>
        </Card>
      ))}
      {invoices && !invoices.items.length && <Text style={{ color: '#6b7280' }}>No invoices yet.</Text>}
      <Text variant="bodySmall" style={{ color: '#9ca3af', marginTop: 16, textAlign: 'center' }}>
        Onboarding, bed transfers and check-outs are available in the web console.
      </Text>
    </Screen>
  );
}
