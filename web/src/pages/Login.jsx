import { useState } from 'react';
import { Navigate, Link as RouterLink, useNavigate } from 'react-router-dom';
import { Alert, Avatar, Box, Button, Card, CardContent, Divider, IconButton, InputAdornment, Stack, TextField, Typography } from '@mui/material';
import HomeWorkIcon from '@mui/icons-material/HomeWork';
import PersonAddIcon from '@mui/icons-material/PersonAddAlt1Outlined';
import VisibilityIcon from '@mui/icons-material/Visibility';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import { useAuth } from '../auth/AuthContext';
import { errorMessage } from '../api/client';

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ username: '', password: '' });
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  if (user) return <Navigate to="/" replace />;

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const loggedIn = await login(form.username, form.password);
      navigate(loggedIn.role === 'tenant' ? '/portal' : '/admin', { replace: true });
    } catch (err) {
      const code = err?.response?.data?.code;
      setError({ message: errorMessage(err, 'Login failed'), severity: code === 'approval_pending' ? 'info' : 'error', code });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        p: 2,
        background: 'linear-gradient(135deg, #4f46e5 0%, #0ea5e9 100%)',
      }}
    >
      <Card sx={{ width: '100%', maxWidth: 420, border: 'none', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
        <CardContent sx={{ p: 4 }}>
          <Stack spacing={1} sx={{ alignItems: 'center', mb: 3 }}>
            <Avatar variant="rounded" sx={{ bgcolor: 'primary.main', width: 56, height: 56 }}>
              <HomeWorkIcon fontSize="large" />
            </Avatar>
            <Typography variant="h5">PG Manager</Typography>
            <Typography variant="body2" color="text.secondary">
              Sign in to manage your PG or view your stay
            </Typography>
          </Stack>
          <form onSubmit={handleSubmit}>
            <Stack spacing={2}>
              {error && (
                <Alert
                  severity={error.severity}
                  action={
                    error.code === 'registration_rejected' ? (
                      <Button color="inherit" size="small" component={RouterLink} to="/signup">
                        Sign up
                      </Button>
                    ) : undefined
                  }
                >
                  {error.message}
                </Alert>
              )}
              <TextField
                label="Username, email or phone"
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                autoFocus
                required
                size="medium"
                autoComplete="username"
                slotProps={{ htmlInput: { autoCapitalize: 'none' } }}
              />
              <TextField
                label="Password"
                type={showPassword ? 'text' : 'password'}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                required
                size="medium"
                autoComplete="current-password"
                slotProps={{
                  input: {
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          onClick={() => setShowPassword((v) => !v)}
                          edge="end"
                        >
                          {showPassword ? <VisibilityOffIcon /> : <VisibilityIcon />}
                        </IconButton>
                      </InputAdornment>
                    ),
                  },
                }}
              />
              <Button type="submit" variant="contained" size="large" disabled={submitting}>
                {submitting ? 'Signing in…' : 'Sign in'}
              </Button>
            </Stack>
          </form>
          <Divider sx={{ my: 3 }}>
            <Typography variant="caption" color="text.secondary">
              New tenant?
            </Typography>
          </Divider>
          <Button component={RouterLink} to="/signup" variant="outlined" fullWidth size="large" startIcon={<PersonAddIcon />}>
            Create an account
          </Button>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', textAlign: 'center', mt: 2 }}>
            Registered by the PG office? Sign in with your phone number; the default password is your phone number.
          </Typography>
        </CardContent>
      </Card>
    </Box>
  );
}
