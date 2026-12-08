import { useEffect, useRef, useState } from 'react';
import { Link as RouterLink, Navigate } from 'react-router-dom';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  CircularProgress,
  FormControlLabel,
  Grid,
  IconButton,
  InputAdornment,
  Link,
  MenuItem,
  Stack,
  Step,
  StepLabel,
  Stepper,
  TextField,
  Typography,
} from '@mui/material';
import HomeWorkIcon from '@mui/icons-material/HomeWork';
import CheckCircleIcon from '@mui/icons-material/CheckCircleOutlined';
import UploadIcon from '@mui/icons-material/CloudUploadOutlined';
import CloseIcon from '@mui/icons-material/Close';
import PdfIcon from '@mui/icons-material/PictureAsPdfOutlined';
import VisibilityIcon from '@mui/icons-material/Visibility';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import LockIcon from '@mui/icons-material/LockOutlined';
import api, { errorMessage } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { ACCEPTED_DOCUMENT_TYPES, DOCUMENT_TYPES, ENUMS, MAX_UPLOAD_MB, formatBytes, labelize, today } from '../utils/format';

const STEPS = ['Account', 'About you', 'ID verification'];
const MAX_FILES = 4;
const INITIAL = {
  full_name: '',
  email: '',
  phone: '',
  username: '',
  password: '',
  confirm: '',
  branch_id: '',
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
  consent: false,
};

function validateStep(step, form, files, usernameState) {
  const errors = {};
  if (step === 0) {
    if (form.full_name.trim().length < 2) errors.full_name = 'Enter your full name';
    if (!/^\S+@\S+\.\S+$/.test(form.email)) errors.email = 'Enter a valid email';
    if (!/^\+?[0-9]{10,15}$/.test(form.phone.replace(/[\s-]/g, ''))) errors.phone = 'Enter a valid 10-digit phone number';
    if (!usernameState.available) errors.username = usernameState.reason || 'Choose an available username';
    if (form.password.length < 8 || !/[A-Za-z]/.test(form.password) || !/[0-9]/.test(form.password)) {
      errors.password = 'At least 8 characters with a letter and a number';
    }
    if (form.confirm !== form.password) errors.confirm = 'Passwords do not match';
  }
  if (step === 1) {
    if (!form.branch_id) errors.branch_id = 'Select the PG you want to join';
    if (form.permanent_address.trim().length < 5) errors.permanent_address = 'Enter your permanent address';
  }
  if (step === 2) {
    if (form.id_proof_number.trim().length < 4) errors.id_proof_number = 'Enter the ID number';
    if (!files.length) errors.files = 'Upload at least one photo or scan of your ID';
    if (!form.consent) errors.consent = 'Consent is required to verify your identity';
  }
  return errors;
}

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

function FilePreview({ file, onRemove }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (!file.type.startsWith('image/')) return undefined;
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);
  return (
    <Box sx={{ position: 'relative', width: 112, height: 112, borderRadius: 2, overflow: 'hidden', border: '1px solid #e5e7eb', bgcolor: '#f8fafc', display: 'grid', placeItems: 'center' }}>
      {url ? <Box component="img" src={url} alt={file.name} sx={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <PdfIcon color="error" fontSize="large" />}
      <IconButton size="small" onClick={onRemove} sx={{ position: 'absolute', top: 4, right: 4, bgcolor: 'rgba(255,255,255,0.9)', '&:hover': { bgcolor: '#fff' } }}>
        <CloseIcon fontSize="small" />
      </IconButton>
      <Typography variant="caption" sx={{ position: 'absolute', bottom: 0, left: 0, right: 0, bgcolor: 'rgba(0,0,0,0.55)', color: '#fff', px: 0.5, textAlign: 'center' }} noWrap>
        {formatBytes(file.size)}
      </Typography>
    </Box>
  );
}

export default function Signup() {
  const { user } = useAuth();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(INITIAL);
  const [files, setFiles] = useState([]);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [branches, setBranches] = useState(null);
  const fileInput = useRef(null);
  const usernameState = useUsernameCheck(form.username.trim());

  useEffect(() => {
    api
      .get('/auth/signup/branches')
      .then(({ data }) => setBranches(data))
      .catch((err) => {
        setBranches([]);
        setServerError(errorMessage(err, 'Registration is not available right now'));
      });
  }, []);

  if (user) return <Navigate to="/" replace />;

  const set = (name) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((e) => ({ ...e, [name]: undefined }));
  };

  const addFiles = (list) => {
    const incoming = Array.from(list || []);
    const tooBig = incoming.find((f) => f.size > MAX_UPLOAD_MB * 1024 * 1024);
    if (tooBig) {
      setErrors((e) => ({ ...e, files: `${tooBig.name} is larger than ${MAX_UPLOAD_MB} MB` }));
      return;
    }
    setFiles((current) => [...current, ...incoming].slice(0, MAX_FILES));
    setErrors((e) => ({ ...e, files: undefined }));
  };

  const next = () => {
    const stepErrors = validateStep(step, form, files, usernameState);
    setErrors(stepErrors);
    if (Object.keys(stepErrors).length === 0) setStep((s) => s + 1);
  };

  const submit = async () => {
    const stepErrors = validateStep(2, form, files, usernameState);
    setErrors(stepErrors);
    if (Object.keys(stepErrors).length) return;
    setSubmitting(true);
    setServerError('');
    const body = new FormData();
    Object.entries(form).forEach(([key, value]) => {
      if (key === 'confirm' || value === '' || value === null) return;
      body.append(key, typeof value === 'boolean' ? String(value) : value);
    });
    files.forEach((file) => body.append('documents', file));
    try {
      const { data } = await api.post('/auth/signup', body, { timeout: 120000 });
      setSubmitted(data);
    } catch (err) {
      setServerError(errorMessage(err, 'Registration failed'));
    } finally {
      setSubmitting(false);
    }
  };

  const field = (name, label, props = {}) => (
    <TextField label={label} value={form[name]} onChange={set(name)} error={Boolean(errors[name])} helperText={errors[name] || props.helperText} fullWidth {...props} />
  );

  const usernameHelper = (() => {
    if (errors.username) return errors.username;
    if (!form.username) return 'Letters, numbers, dots or underscores. You will sign in with this.';
    if (usernameState.checking) return 'Checking availability…';
    return usernameState.available ? 'Username is available' : usernameState.reason;
  })();

  return (
    <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', p: 2, background: 'linear-gradient(135deg, #4f46e5 0%, #0ea5e9 100%)' }}>
      <Card sx={{ width: '100%', maxWidth: 720, border: 'none', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
        <CardContent sx={{ p: { xs: 2.5, sm: 4 } }}>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', mb: 3 }}>
            <Avatar variant="rounded" sx={{ bgcolor: 'primary.main', width: 48, height: 48 }}>
              <HomeWorkIcon />
            </Avatar>
            <Box>
              <Typography variant="h5">Tenant registration</Typography>
              <Typography variant="body2" color="text.secondary">
                Create your account. The PG management will verify your details and approve it.
              </Typography>
            </Box>
          </Stack>

          {submitted ? (
            <Stack spacing={2} sx={{ alignItems: 'center', textAlign: 'center', py: 3 }}>
              <CheckCircleIcon color="success" sx={{ fontSize: 64 }} />
              <Typography variant="h6">Registration submitted</Typography>
              <Typography color="text.secondary" sx={{ maxWidth: 460 }}>
                {submitted.message} Your username is <strong>{form.username.trim().toLowerCase()}</strong>.
              </Typography>
              <Button component={RouterLink} to="/login" variant="contained">
                Back to sign in
              </Button>
            </Stack>
          ) : (
            <>
              <Stepper activeStep={step} alternativeLabel sx={{ mb: 3 }}>
                {STEPS.map((label) => (
                  <Step key={label}>
                    <StepLabel>{label}</StepLabel>
                  </Step>
                ))}
              </Stepper>
              {serverError && (
                <Alert severity="error" sx={{ mb: 2 }}>
                  {serverError}
                </Alert>
              )}

              {step === 0 && (
                <Grid container spacing={2}>
                  <Grid size={12}>{field('full_name', 'Full name (as on ID)', { required: true, autoFocus: true })}</Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>{field('email', 'Email', { type: 'email', required: true })}</Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>{field('phone', 'Mobile number', { required: true, slotProps: { htmlInput: { inputMode: 'tel' } } })}</Grid>
                  <Grid size={12}>
                    <TextField
                      label="Username"
                      value={form.username}
                      onChange={set('username')}
                      required
                      fullWidth
                      error={Boolean(errors.username) || (Boolean(form.username) && !usernameState.checking && !usernameState.available)}
                      helperText={usernameHelper}
                      slotProps={{
                        formHelperText: { sx: { color: form.username && usernameState.available && !errors.username ? 'success.main' : undefined } },
                        input: { endAdornment: usernameState.checking ? <CircularProgress size={18} /> : null },
                        htmlInput: { autoCapitalize: 'none', autoComplete: 'username' },
                      }}
                    />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    {field('password', 'Password', {
                      required: true,
                      type: showPassword ? 'text' : 'password',
                      autoComplete: 'new-password',
                      helperText: '8+ characters, with a letter and a number',
                      slotProps: {
                        input: {
                          endAdornment: (
                            <InputAdornment position="end">
                              <IconButton onClick={() => setShowPassword((v) => !v)} edge="end" aria-label="Toggle password visibility">
                                {showPassword ? <VisibilityOffIcon /> : <VisibilityIcon />}
                              </IconButton>
                            </InputAdornment>
                          ),
                        },
                      },
                    })}
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>{field('confirm', 'Confirm password', { required: true, type: showPassword ? 'text' : 'password', autoComplete: 'new-password' })}</Grid>
                </Grid>
              )}

              {step === 1 && (
                <Grid container spacing={2}>
                  <Grid size={{ xs: 12, sm: 7 }}>
                    {field('branch_id', 'PG / Branch', {
                      select: true,
                      required: true,
                      children: (branches || []).map((b) => (
                        <MenuItem key={b.id} value={b.id}>
                          {b.name} · {b.city}
                        </MenuItem>
                      )),
                    })}
                  </Grid>
                  <Grid size={{ xs: 12, sm: 5 }}>
                    {field('preferred_check_in_date', 'Preferred move-in date', { type: 'date', slotProps: { inputLabel: { shrink: true }, htmlInput: { min: today() } } })}
                  </Grid>
                  <Grid size={{ xs: 12, sm: 4 }}>
                    {field('gender', 'Gender', {
                      select: true,
                      children: [<MenuItem key="" value=""><em>Prefer not to say</em></MenuItem>, ...ENUMS.genders.map((g) => <MenuItem key={g} value={g}>{labelize(g)}</MenuItem>)],
                    })}
                  </Grid>
                  <Grid size={{ xs: 12, sm: 4 }}>{field('date_of_birth', 'Date of birth', { type: 'date', slotProps: { inputLabel: { shrink: true } } })}</Grid>
                  <Grid size={{ xs: 12, sm: 4 }}>{field('occupation', 'Occupation')}</Grid>
                  <Grid size={12}>{field('organization', 'Company / College')}</Grid>
                  <Grid size={12}>{field('permanent_address', 'Permanent address', { required: true, multiline: true, minRows: 2 })}</Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>{field('emergency_contact_name', 'Emergency contact name')}</Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>{field('emergency_contact_phone', 'Emergency contact phone')}</Grid>
                  <Grid size={12}>{field('message', 'Message to the PG (optional)', { multiline: true, minRows: 2, placeholder: 'Room preference, food preference, etc.' })}</Grid>
                </Grid>
              )}

              {step === 2 && (
                <Grid container spacing={2}>
                  <Grid size={{ xs: 12, sm: 5 }}>
                    {field('id_proof_type', 'ID proof type', {
                      select: true,
                      required: true,
                      children: DOCUMENT_TYPES.map((t) => (
                        <MenuItem key={t.value} value={t.value}>
                          {t.label}
                        </MenuItem>
                      )),
                    })}
                  </Grid>
                  <Grid size={{ xs: 12, sm: 7 }}>{field('id_proof_number', 'ID number', { required: true })}</Grid>
                  <Grid size={12}>
                    <Box
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        addFiles(e.dataTransfer.files);
                      }}
                      onClick={() => files.length < MAX_FILES && fileInput.current?.click()}
                      sx={{
                        border: '2px dashed',
                        borderColor: errors.files ? 'error.main' : 'divider',
                        borderRadius: 2,
                        p: 3,
                        textAlign: 'center',
                        cursor: files.length < MAX_FILES ? 'pointer' : 'default',
                        bgcolor: '#f8fafc',
                      }}
                    >
                      <UploadIcon color="primary" sx={{ fontSize: 40 }} />
                      <Typography sx={{ fontWeight: 600 }}>Upload photos or scans of your ID</Typography>
                      <Typography variant="body2" color="text.secondary">
                        Front and back if applicable · JPEG, PNG or PDF · up to {MAX_FILES} files, {MAX_UPLOAD_MB} MB each
                      </Typography>
                      <input ref={fileInput} type="file" hidden multiple accept={ACCEPTED_DOCUMENT_TYPES} onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
                    </Box>
                    {errors.files && (
                      <Typography variant="caption" color="error" sx={{ display: 'block', mt: 0.5 }}>
                        {errors.files}
                      </Typography>
                    )}
                    {files.length > 0 && (
                      <Stack direction="row" spacing={1.5} sx={{ mt: 2, flexWrap: 'wrap', rowGap: 1.5 }}>
                        {files.map((file, index) => (
                          <FilePreview key={`${file.name}-${index}`} file={file} onRemove={() => setFiles((list) => list.filter((_, i) => i !== index))} />
                        ))}
                      </Stack>
                    )}
                  </Grid>
                  <Grid size={12}>
                    <Alert icon={<LockIcon />} severity="info" variant="outlined">
                      Your documents are encrypted and only visible to the management of the PG you apply to. They are deleted if
                      your application is rejected, and after you move out.
                    </Alert>
                  </Grid>
                  <Grid size={12}>
                    <FormControlLabel
                      control={<Checkbox checked={form.consent} onChange={set('consent')} />}
                      label="I consent to the PG storing my identity documents to verify my identity and for police verification as required by law."
                    />
                    {errors.consent && (
                      <Typography variant="caption" color="error" sx={{ display: 'block' }}>
                        {errors.consent}
                      </Typography>
                    )}
                  </Grid>
                </Grid>
              )}

              <Stack direction="row" spacing={1} sx={{ mt: 3, alignItems: 'center' }}>
                <Link component={RouterLink} to="/login" variant="body2" sx={{ flex: 1 }}>
                  Already registered? Sign in
                </Link>
                {step > 0 && (
                  <Button onClick={() => setStep((s) => s - 1)} disabled={submitting}>
                    Back
                  </Button>
                )}
                {step < STEPS.length - 1 ? (
                  <Button variant="contained" onClick={next} disabled={branches === null}>
                    Continue
                  </Button>
                ) : (
                  <Button variant="contained" onClick={submit} disabled={submitting}>
                    {submitting ? 'Submitting…' : 'Submit registration'}
                  </Button>
                )}
              </Stack>
            </>
          )}
        </CardContent>
      </Card>
    </Box>
  );
}
