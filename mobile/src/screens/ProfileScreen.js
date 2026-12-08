import { useState } from 'react';
import { Alert } from 'react-native';
import { Avatar, Button, Card, Text, TextInput } from 'react-native-paper';
import api, { errorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Row, Screen, SectionTitle, styles } from '../components/ui';
import { labelize } from '../utils/format';

export default function ProfileScreen({ navigation }) {
  const { user, logout } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [saving, setSaving] = useState(false);

  const changePassword = async () => {
    if (next.length < 8) {
      Alert.alert('Weak password', 'New password must be at least 8 characters.');
      return;
    }
    setSaving(true);
    try {
      await api.post('/auth/change-password', { current_password: current, new_password: next });
      setCurrent('');
      setNext('');
      Alert.alert('Done', 'Your password has been updated.');
    } catch (err) {
      Alert.alert('Could not update password', errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      <Card style={styles.card} mode="contained">
        <Card.Content style={{ alignItems: 'center' }}>
          <Avatar.Text size={64} label={user.full_name[0].toUpperCase()} />
          <Text variant="titleLarge" style={{ fontWeight: '700', marginTop: 8 }}>
            {user.full_name}
          </Text>
          <Text style={{ color: '#6b7280' }}>
            {labelize(user.role)}
            {user.branch_name ? ` · ${user.branch_name}` : ''}
          </Text>
        </Card.Content>
      </Card>
      <Card style={styles.card} mode="contained">
        <Card.Content>
          {user.username ? <Row label="Username" value={user.username} /> : null}
          <Row label="Email" value={user.email} />
          <Row label="Phone" value={user.phone || '—'} />
        </Card.Content>
      </Card>
      {user.role === 'tenant' && (
        <Button mode="outlined" icon="card-account-details-outline" onPress={() => navigation.navigate('Documents')} style={{ marginBottom: 8 }}>
          My ID documents
        </Button>
      )}

      <SectionTitle>Change password</SectionTitle>
      <TextInput label="Current password" value={current} onChangeText={setCurrent} secureTextEntry mode="outlined" style={{ marginBottom: 12 }} />
      <TextInput label="New password" value={next} onChangeText={setNext} secureTextEntry mode="outlined" style={{ marginBottom: 12 }} />
      <Button mode="contained-tonal" onPress={changePassword} loading={saving} disabled={saving || !current || !next}>
        Update password
      </Button>

      <Button mode="outlined" icon="logout" textColor="#dc2626" style={{ marginTop: 32 }} onPress={logout}>
        Sign out
      </Button>
    </Screen>
  );
}
