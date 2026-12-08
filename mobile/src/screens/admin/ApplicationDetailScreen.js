import { useState } from 'react';
import { Alert, View } from 'react-native';
import { Button, Card, HelperText, Text, TextInput } from 'react-native-paper';
import api, { errorMessage } from '../../api/client';
import useFetch from '../../api/useFetch';
import { ChipSelect, ErrorState, Loading, Row, Screen, SectionTitle, StatusChip, styles } from '../../components/ui';
import { DocumentList, DocumentThumbnail, DocumentViewerModal } from '../../components/Documents';
import { formatCurrency, formatDate, isISODate, labelize, todayISO } from '../../utils/format';

export default function ApplicationDetailScreen({ route, navigation }) {
  const { id } = route.params;
  const { data: app, loading, error, refreshing, refresh, reload } = useFetch(`/applications/${id}`);
  const [mode, setMode] = useState(null); // approve | reject
  const [bedId, setBedId] = useState(null);
  const [checkIn, setCheckIn] = useState(todayISO());
  const [rent, setRent] = useState('');
  const [deposit, setDeposit] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [viewing, setViewing] = useState(null);
  const { data: beds } = useFetch(mode === 'approve' && app ? '/beds/available' : null, { branch_id: app?.branch_id });

  if (loading && !app) return <Loading />;
  if (error && !app) return <ErrorState message={error} />;

  const pending = app.status === 'pending';
  const selectedBed = beds?.find((b) => b.id === bedId);

  const approve = async () => {
    if (!isISODate(checkIn)) {
      Alert.alert('Check-in date', 'Use the format YYYY-MM-DD.');
      return;
    }
    if (!bedId && !rent) {
      Alert.alert('Monthly rent', 'Enter the monthly rent when no bed is allocated.');
      return;
    }
    setBusy(true);
    try {
      const payload = { check_in_date: checkIn };
      if (bedId) payload.bed_id = bedId;
      if (rent) payload.monthly_rent = Number(rent);
      if (deposit) payload.security_deposit = Number(deposit);
      await api.post(`/applications/${id}/approve`, payload);
      Alert.alert('Approved', `${app.full_name} can now sign in as a tenant.`);
      navigation.goBack();
    } catch (err) {
      Alert.alert('Could not approve', errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const reject = async () => {
    setBusy(true);
    try {
      await api.post(`/applications/${id}/reject`, { reason: reason.trim() });
      Alert.alert('Rejected', 'The applicant will see the reason when they try to sign in.');
      navigation.goBack();
    } catch (err) {
      Alert.alert('Could not reject', errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <Card style={styles.card} mode="contained">
        <Card.Content>
          <View style={[styles.row, { marginBottom: 8 }]}>
            <View style={{ flex: 1 }}>
              <Text variant="titleLarge" style={{ fontWeight: '700' }}>
                {app.full_name}
              </Text>
              <Text style={{ color: '#6b7280' }}>@{app.username}</Text>
            </View>
            <StatusChip value={app.status} compact={false} />
          </View>
          <Row label="Phone" value={app.phone} />
          <Row label="Email" value={app.email} />
          <Row label="Branch" value={app.branch_name} />
          <Row label="Move-in" value={formatDate(app.preferred_check_in_date)} />
          <Row label="Gender" value={labelize(app.gender)} />
          <Row label="Date of birth" value={formatDate(app.date_of_birth)} />
          <Row label="Occupation" value={app.occupation || '—'} />
          <Row label="Company / College" value={app.organization || '—'} />
          <Row label="ID proof" value={app.id_proof_type ? `${app.id_proof_type} · ${app.id_proof_number || 'removed'}` : '—'} />
          <Row label="Emergency" value={app.emergency_contact_name ? `${app.emergency_contact_name} (${app.emergency_contact_phone || '—'})` : '—'} />
          <Row label="Address" value={app.permanent_address || '—'} />
          {app.message ? <Text style={{ marginTop: 8, fontStyle: 'italic' }}>“{app.message}”</Text> : null}
          {app.review_notes ? <Text style={{ marginTop: 8, color: app.status === 'rejected' ? '#dc2626' : '#16a34a' }}>Review: {app.review_notes}</Text> : null}
        </Card.Content>
      </Card>

      <SectionTitle>ID documents</SectionTitle>
      <View style={[styles.row, { flexWrap: 'wrap', gap: 8, marginBottom: 12 }]}>
        {app.documents.map((doc) => (
          <DocumentThumbnail key={doc.id} document={doc} onPress={setViewing} size={104} />
        ))}
      </View>
      <DocumentList documents={app.documents} staff canDelete={false} onChanged={reload} />
      <DocumentViewerModal document={viewing} onClose={() => setViewing(null)} />

      {pending && !mode && (
        <View style={[styles.row, { gap: 12, marginTop: 8 }]}>
          <Button mode="outlined" textColor="#dc2626" style={{ flex: 1 }} onPress={() => setMode('reject')}>
            Reject
          </Button>
          <Button mode="contained" style={{ flex: 1 }} onPress={() => setMode('approve')}>
            Approve
          </Button>
        </View>
      )}

      {pending && mode === 'approve' && (
        <Card style={styles.card} mode="contained">
          <Card.Content>
            <Text variant="titleMedium" style={{ fontWeight: '700', marginBottom: 8 }}>
              Approve & allocate
            </Text>
            <ChipSelect
              label={`Bed (${beds?.length ?? 0} available)`}
              options={[{ value: null, label: 'Allocate later' }, ...(beds || []).map((b) => ({ value: b.id, label: `${b.room_number}-${b.bed_label} · ${formatCurrency(b.rent_per_bed)}` }))]}
              value={bedId}
              onChange={setBedId}
            />
            <TextInput label="Check-in date (YYYY-MM-DD)" value={checkIn} onChangeText={setCheckIn} mode="outlined" style={{ marginBottom: 8 }} />
            <TextInput label="Monthly rent (₹)" value={rent} onChangeText={setRent} keyboardType="numeric" mode="outlined" />
            <HelperText type="info" visible>
              {selectedBed ? `Leave blank to use ${formatCurrency(selectedBed.rent_per_bed)}` : 'Required when no bed is allocated'}
            </HelperText>
            <TextInput label="Security deposit (₹)" value={deposit} onChangeText={setDeposit} keyboardType="numeric" mode="outlined" style={{ marginBottom: 12 }} />
            <View style={[styles.row, { gap: 12 }]}>
              <Button style={{ flex: 1 }} onPress={() => setMode(null)} disabled={busy}>
                Cancel
              </Button>
              <Button mode="contained" style={{ flex: 1 }} onPress={approve} loading={busy} disabled={busy}>
                Approve
              </Button>
            </View>
          </Card.Content>
        </Card>
      )}

      {pending && mode === 'reject' && (
        <Card style={styles.card} mode="contained">
          <Card.Content>
            <TextInput label="Reason for rejection" value={reason} onChangeText={setReason} mode="outlined" multiline />
            <HelperText type="info" visible>
              Shown to the applicant. Their uploaded documents will be deleted.
            </HelperText>
            <View style={[styles.row, { gap: 12 }]}>
              <Button style={{ flex: 1 }} onPress={() => setMode(null)} disabled={busy}>
                Cancel
              </Button>
              <Button mode="contained" buttonColor="#dc2626" style={{ flex: 1 }} onPress={reject} loading={busy} disabled={busy || reason.trim().length < 3}>
                Reject
              </Button>
            </View>
          </Card.Content>
        </Card>
      )}
    </Screen>
  );
}
