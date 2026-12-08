import { useState } from 'react';
import { Alert, View } from 'react-native';
import { Button, Card, Text, TextInput } from 'react-native-paper';
import api, { errorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { ChipSelect, Row, Screen, SectionTitle, StatusChip, styles } from '../components/ui';
import { ENUMS, formatDate, labelize } from '../utils/format';

export default function ComplaintDetailScreen({ route, navigation }) {
  const { isStaff } = useAuth();
  const [complaint, setComplaint] = useState(route.params.complaint);
  const [status, setStatus] = useState(complaint.status);
  const [assignedTo, setAssignedTo] = useState(complaint.assigned_to || '');
  const [notes, setNotes] = useState(complaint.resolution_notes || '');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      const { data } = await api.patch(`/complaints/${complaint.id}`, {
        status,
        assigned_to: assignedTo || undefined,
        resolution_notes: notes || undefined,
      });
      setComplaint(data);
      navigation.goBack();
    } catch (err) {
      Alert.alert('Update failed', errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const withdraw = () =>
    Alert.alert('Withdraw complaint?', 'This removes the complaint.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Withdraw',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/complaints/${complaint.id}`);
            navigation.goBack();
          } catch (err) {
            Alert.alert('Error', errorMessage(err));
          }
        },
      },
    ]);

  return (
    <Screen>
      <Card style={styles.card} mode="contained">
        <Card.Content>
          <View style={[styles.row, { marginBottom: 8 }]}>
            <Text variant="titleMedium" style={{ fontWeight: '700', flex: 1 }}>
              {complaint.title}
            </Text>
            <StatusChip value={complaint.status} compact={false} />
          </View>
          <Text style={{ marginBottom: 12 }}>{complaint.description}</Text>
          <Row label="Category" value={labelize(complaint.category)} />
          <Row label="Priority" value={labelize(complaint.priority)} />
          <Row label="Raised on" value={formatDate(complaint.created_at)} />
          {isStaff && <Row label="Tenant" value={`${complaint.tenant_name}${complaint.room_number ? ` · ${complaint.room_number}` : ''}`} />}
          {complaint.assigned_to && <Row label="Assigned to" value={complaint.assigned_to} />}
          {complaint.resolved_at && <Row label="Resolved on" value={formatDate(complaint.resolved_at)} />}
          {complaint.resolution_notes && !isStaff && (
            <View style={{ marginTop: 12, padding: 12, borderRadius: 8, backgroundColor: '#ecfdf5' }}>
              <Text style={{ fontWeight: '600' }}>Update from management</Text>
              <Text>{complaint.resolution_notes}</Text>
            </View>
          )}
        </Card.Content>
      </Card>

      {isStaff ? (
        <>
          <SectionTitle>Update</SectionTitle>
          <ChipSelect options={ENUMS.complaintStatus} value={status} onChange={setStatus} />
          <TextInput label="Assigned to" value={assignedTo} onChangeText={setAssignedTo} mode="outlined" style={{ marginBottom: 12 }} />
          <TextInput label="Resolution notes" value={notes} onChangeText={setNotes} mode="outlined" multiline style={{ marginBottom: 16, minHeight: 90 }} />
          <Button mode="contained" onPress={save} loading={saving} disabled={saving}>
            Save update
          </Button>
        </>
      ) : (
        complaint.status === 'open' && (
          <Button mode="outlined" textColor="#dc2626" onPress={withdraw}>
            Withdraw complaint
          </Button>
        )
      )}
    </Screen>
  );
}
