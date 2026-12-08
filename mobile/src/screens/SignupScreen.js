import { useEffect, useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, View } from 'react-native';
import { Button, Card, Checkbox, HelperText, Icon, IconButton, Text, TextInput } from 'react-native-paper';
import api, { errorMessage } from '../api/client';
import { ChipSelect, Screen, SectionTitle, styles } from '../components/ui';
import { SourceButtons } from '../components/Documents';
import { appendFile, multipartConfig } from '../utils/files';
import { DOCUMENT_TYPES, ENUMS, documentTypeLabel, formatBytes, isISODate } from '../utils/format';
import { theme } from '../theme';

const MAX_FILES = 4;
const INITIAL = {
  full_name: '',
  email: '',
  phone: '',
  username: '',
  password: '',
  confirm: '',
  branch_id: null,
  preferred_check_in_date: '',
  gender: '',
  date_of_birth: '',
  occupation: '',
  organization: '',
  permanent_address: '',
  emergency_contact_name: '',
  emergency_contact_phone: '',
  message: '',
  id_proof_type: 'aadhaar',
  id_proof_number: '',
};

function useUsernameCheck(username) {
  const [state, setState] = useState({ checking: false, available: false, reason: '' });
  useEffect(() => {
    if (!username) {
      setState({ checking: false, available: false, reason: '' });
      return undefined;
    }
    setState((s) => ({ ...s, checking: true }));
    const timer = setTimeout(() => {
      api
        .get('/auth/signup/username-available', { params: { username } })
        .then(({ data }) => setState({ checking: false, available: data.available, reason: data.reason || '' }))
        .catch((err) => setState({ checking: false, available: false, reason: errorMessage(err) }));
    }, 400);
    return () => clearTimeout(timer);
  }, [username]);
  return state;
}

function validate(form, files, consent, usernameState) {
  const e = {};
  if (form.full_name.trim().length < 2) e.full_name = 'Enter your full name';
  if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) e.email = 'Enter a valid email';
  if (!/^\+?[0-9]{10,15}$/.test(form.phone.replace(/[\s-]/g, ''))) e.phone = 'Enter a valid 10-digit mobile number';
  if (!usernameState.available) e.username = usernameState.reason || 'Choose an available username';
  if (form.password.length < 8 || !/[A-Za-z]/.test(form.password) || !/[0-9]/.test(form.password)) e.password = 'At least 8 characters with a letter and a number';
  if (form.confirm !== form.password) e.confirm = 'Passwords do not match';
  if (!form.branch_id) e.branch_id = 'Select the PG you want to join';
  if (form.date_of_birth && !isISODate(form.date_of_birth)) e.date_of_birth = 'Use YYYY-MM-DD';
  if (form.preferred_check_in_date && !isISODate(form.preferred_check_in_date)) e.preferred_check_in_date = 'Use YYYY-MM-DD';
  if (form.permanent_address.trim().length < 5) e.permanent_address = 'Enter your permanent address';
  if (form.id_proof_number.trim().length < 4) e.id_proof_number = 'Enter the ID number';
  if (!files.length) e.files = 'Add at least one photo or scan of your ID';
  if (!consent) e.consent = 'Consent is required to verify your identity';
  return e;
}

export default function SignupScreen({ navigation }) {
  const [form, setForm] = useState(INITIAL);
  const [files, setFiles] = useState([]);
  const [consent, setConsent] = useState(false);
  const [branches, setBranches] = useState([]);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(null);
  const [secure, setSecure] = useState(true);
  const usernameState = useUsernameCheck(form.username.trim());

  useEffect(() => {
    api
      .get('/auth/signup/branches')
      .then(({ data }) => setBranches(data))
      .catch((err) => setServerError(errorMessage(err, 'Registration is not available right now')));
  }, []);

  const set = (name) => (value) => {
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((e) => ({ ...e, [name]: undefined }));
  };

  const input = (name, label, { hint, ...props } = {}) => (
    <View style={{ marginBottom: 4 }}>
      <TextInput label={label} value={form[name]} onChangeText={set(name)} mode="outlined" error={Boolean(errors[name])} {...props} />
      <HelperText type={errors[name] ? 'error' : 'info'} visible={Boolean(errors[name] || hint)}>
        {errors[name] || hint}
      </HelperText>
    </View>
  );

  const submit = async () => {
    const found = validate(form, files, consent, usernameState);
    setErrors(found);
    if (Object.keys(found).length) {
      setServerError('Please fix the highlighted fields.');
      return;
    }
    setSubmitting(true);
    setServerError('');
    const body = new FormData();
    Object.entries(form).forEach(([key, value]) => {
      if (key === 'confirm' || value === '' || value === null) return;
      body.append(key, String(value).trim());
    });
    body.append('consent', 'true');
    files.forEach((file) => appendFile(body, 'documents', file));
    try {
      const { data } = await api.post('/auth/signup', body, multipartConfig);
      setDone(data);
    } catch (err) {
      setServerError(errorMessage(err, 'Registration failed'));
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <View style={[styles.center, { backgroundColor: '#fff' }]}>
        <Icon source="check-circle-outline" size={72} color="#16a34a" />
        <Text variant="titleLarge" style={{ fontWeight: '700', marginTop: 12 }}>
          Registration submitted
        </Text>
        <Text style={{ textAlign: 'center', color: '#6b7280', marginTop: 8 }}>{done.message}</Text>
        <Text style={{ marginTop: 8 }}>
          Username: <Text style={{ fontWeight: '700' }}>{form.username.trim().toLowerCase()}</Text>
        </Text>
        <Button mode="contained" style={{ marginTop: 24 }} onPress={() => navigation.goBack()}>
          Back to sign in
        </Button>
      </View>
    );
  }

  const usernameHint = form.username
    ? usernameState.checking
      ? 'Checking availability…'
      : usernameState.available
        ? 'Username is available'
        : usernameState.reason
    : 'You will sign in with this username';

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen>
        <Text style={{ color: '#6b7280', marginBottom: 8 }}>Create your account. The PG management will verify your details and approve it.</Text>

        <SectionTitle>Account</SectionTitle>
        {input('full_name', 'Full name (as on ID)')}
        {input('email', 'Email', { keyboardType: 'email-address', autoCapitalize: 'none' })}
        {input('phone', 'Mobile number', { keyboardType: 'phone-pad' })}
        <View style={{ marginBottom: 4 }}>
          <TextInput label="Username" value={form.username} onChangeText={set('username')} mode="outlined" autoCapitalize="none" autoCorrect={false} error={Boolean(errors.username) || (Boolean(form.username) && !usernameState.checking && !usernameState.available)} />
          <HelperText type={errors.username || (form.username && !usernameState.checking && !usernameState.available) ? 'error' : 'info'} visible style={usernameState.available && !errors.username ? { color: '#16a34a' } : undefined}>
            {errors.username || usernameHint}
          </HelperText>
        </View>
        {input('password', 'Password', { secureTextEntry: secure, hint: '8+ characters with a letter and a number', right: <TextInput.Icon icon={secure ? 'eye' : 'eye-off'} onPress={() => setSecure(!secure)} /> })}
        {input('confirm', 'Confirm password', { secureTextEntry: secure })}

        <SectionTitle>About you</SectionTitle>
        <ChipSelect label="PG / Branch" options={branches.map((b) => ({ value: b.id, label: `${b.name} · ${b.city}` }))} value={form.branch_id} onChange={set('branch_id')} error={errors.branch_id} />
        {input('preferred_check_in_date', 'Preferred move-in date (YYYY-MM-DD)', { keyboardType: 'numbers-and-punctuation' })}
        <ChipSelect label="Gender" options={ENUMS.genders} value={form.gender} onChange={(v) => set('gender')(form.gender === v ? '' : v)} />
        {input('date_of_birth', 'Date of birth (YYYY-MM-DD)', { keyboardType: 'numbers-and-punctuation' })}
        {input('occupation', 'Occupation')}
        {input('organization', 'Company / College')}
        {input('permanent_address', 'Permanent address', { multiline: true })}
        {input('emergency_contact_name', 'Emergency contact name')}
        {input('emergency_contact_phone', 'Emergency contact phone', { keyboardType: 'phone-pad' })}
        {input('message', 'Message to the PG (optional)', { multiline: true })}

        <SectionTitle>ID verification</SectionTitle>
        <ChipSelect label="ID proof type" options={DOCUMENT_TYPES} value={form.id_proof_type} onChange={set('id_proof_type')} format={documentTypeLabel} />
        {input('id_proof_number', 'ID number', { autoCapitalize: 'characters' })}
        <Text variant="labelLarge" style={{ marginBottom: 6 }}>
          Photos or scans of your ID ({files.length}/{MAX_FILES})
        </Text>
        <SourceButtons disabled={files.length >= MAX_FILES || submitting} onPick={(file) => { setFiles((list) => [...list, file].slice(0, MAX_FILES)); setErrors((e) => ({ ...e, files: undefined })); }} />
        <View style={[styles.row, { flexWrap: 'wrap', gap: 8, marginTop: 10 }]}>
          {files.map((file, index) => (
            <View key={`${file.uri}-${index}`} style={{ width: 88 }}>
              {file.type.startsWith('image/') ? (
                <Image source={{ uri: file.uri }} style={{ width: 88, height: 88, borderRadius: 10 }} />
              ) : (
                <View style={[styles.center, { width: 88, height: 88, borderRadius: 10, backgroundColor: '#f1f5f9', padding: 0 }]}>
                  <Icon source="file-pdf-box" size={36} color={theme.colors.error} />
                </View>
              )}
              <IconButton icon="close-circle" size={20} style={{ position: 'absolute', top: -10, right: -10 }} onPress={() => setFiles((list) => list.filter((_, i) => i !== index))} />
              {file.size ? <Text variant="labelSmall" style={{ textAlign: 'center', color: '#6b7280' }}>{formatBytes(file.size)}</Text> : null}
            </View>
          ))}
        </View>
        <HelperText type="error" visible={Boolean(errors.files)}>
          {errors.files}
        </HelperText>

        <Card style={[styles.card, { backgroundColor: '#eff6ff' }]} mode="contained">
          <Card.Content style={styles.row}>
            <Icon source="lock-outline" size={20} color={theme.colors.primary} />
            <Text variant="bodySmall" style={{ flex: 1, marginLeft: 8 }}>
              Your documents are encrypted and only visible to the management of the PG you apply to. They are deleted if your application is rejected, and after you move out.
            </Text>
          </Card.Content>
        </Card>
        <Checkbox.Item
          label="I consent to the PG storing my identity documents for verification and police verification as required by law."
          status={consent ? 'checked' : 'unchecked'}
          onPress={() => { setConsent(!consent); setErrors((e) => ({ ...e, consent: undefined })); }}
          position="leading"
          labelStyle={{ textAlign: 'left', fontSize: 14 }}
          style={{ paddingHorizontal: 0 }}
        />
        <HelperText type="error" visible={Boolean(errors.consent)}>
          {errors.consent}
        </HelperText>

        {serverError ? (
          <HelperText type="error" visible style={{ fontSize: 14 }}>
            {serverError}
          </HelperText>
        ) : null}
        <Button mode="contained" onPress={submit} loading={submitting} disabled={submitting} contentStyle={{ paddingVertical: 6 }}>
          Submit registration
        </Button>
      </Screen>
    </KeyboardAvoidingView>
  );
}
