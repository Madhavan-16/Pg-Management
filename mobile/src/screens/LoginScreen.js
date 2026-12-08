import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { Button, HelperText, Icon, Text, TextInput } from 'react-native-paper';
import { useAuth } from '../context/AuthContext';
import { API_URL, errorMessage } from '../api/client';
import { theme } from '../theme';

export default function LoginScreen({ navigation }) {
  const { login } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [secure, setSecure] = useState(true);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    if (!username || !password) {
      setError({ message: 'Enter your username/phone and password', type: 'error' });
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await login(username.trim(), password);
    } catch (err) {
      const pending = err?.response?.data?.code === 'approval_pending';
      setError({ message: errorMessage(err, 'Login failed'), type: pending ? 'info' : 'error' });
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.header}>
        <View style={styles.logo}>
          <Icon source="home-city" size={40} color="#fff" />
        </View>
        <Text variant="headlineMedium" style={styles.title}>
          PG Manager
        </Text>
        <Text style={styles.subtitle}>Your stay, rent and requests in one place</Text>
      </View>
      <View style={styles.card}>
        <TextInput label="Username, phone or email" value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} mode="outlined" left={<TextInput.Icon icon="account" />} />
        <TextInput
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry={secure}
          mode="outlined"
          style={{ marginTop: 12 }}
          left={<TextInput.Icon icon="lock" />}
          right={<TextInput.Icon icon={secure ? 'eye' : 'eye-off'} onPress={() => setSecure(!secure)} />}
          onSubmitEditing={submit}
        />
        <HelperText type={error?.type === 'info' ? 'info' : 'error'} visible={Boolean(error)} style={error?.type === 'info' ? { color: theme.colors.primary } : undefined}>
          {error?.message}
        </HelperText>
        <Button mode="contained" onPress={submit} loading={loading} disabled={loading} contentStyle={{ paddingVertical: 6 }}>
          Sign in
        </Button>
        <Button mode="outlined" icon="account-plus-outline" onPress={() => navigation.navigate('Signup')} style={{ marginTop: 12 }} contentStyle={{ paddingVertical: 4 }}>
          New tenant? Create an account
        </Button>
        <Text variant="bodySmall" style={styles.hint}>
          Registered by the PG office? Your default password is your phone number.
        </Text>
        <Text variant="bodySmall" style={[styles.hint, { marginTop: 4 }]}>
          Server: {API_URL}
        </Text>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.primary, justifyContent: 'center', padding: 20 },
  header: { alignItems: 'center', marginBottom: 24 },
  logo: { width: 72, height: 72, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  title: { color: '#fff', fontWeight: '700', marginTop: 12 },
  subtitle: { color: 'rgba(255,255,255,0.85)' },
  card: { backgroundColor: '#fff', borderRadius: 20, padding: 20 },
  hint: { color: '#6b7280', textAlign: 'center', marginTop: 16 },
});
