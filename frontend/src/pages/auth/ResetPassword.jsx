/**
 * RETAILQ - Reset Password Page
 * Reached via the link emailed by /auth/forgot-password:
 * /reset-password?token=<rawToken>
 */
import { useState } from 'react';
import { Link as RouterLink, useNavigate, useSearchParams } from 'react-router-dom';
import { TextField, Button, Alert, Link, IconButton, InputAdornment, CircularProgress } from '@mui/material';
import { Visibility, VisibilityOff, LockOutlined, ArrowBackOutlined } from '@mui/icons-material';
import authApi from '../../api/auth.api';

const AUTH_INPUT_SX = {
  '& .MuiOutlinedInput-root': {
    bgcolor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(139,92,246,0.08)' : '#f5f3ff'),
    '& fieldset': { borderColor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(139,92,246,0.25)' : '#ede9fe') },
  },
};

function passwordIssues(password) {
  const issues = [];
  if (password.length < 8) issues.push('at least 8 characters');
  if (!/[A-Z]/.test(password)) issues.push('an uppercase letter');
  if (!/[0-9]/.test(password)) issues.push('a number');
  return issues;
}

function ResetPassword() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get('token') || '';

  const [form, setForm] = useState({ newPassword: '', confirmPassword: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!token) {
      setError('This reset link is missing its token. Please request a new one.');
      return;
    }

    const issues = passwordIssues(form.newPassword);
    if (issues.length) {
      setError(`Password must contain ${issues.join(', ')}.`);
      return;
    }

    if (form.newPassword !== form.confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setLoading(true);
    try {
      await authApi.resetPassword({ token, newPassword: form.newPassword });
      setSuccess(true);
      setTimeout(() => navigate('/login'), 2500);
    } catch (err) {
      setError(err.response?.data?.message || 'This reset link is invalid or has expired.');
    } finally {
      setLoading(false);
    }
  };

  if (success) {
    return (
      <div>
        <h2 className="text-2xl font-bold text-gray-900 dark:text-slate-100 mb-3">Password reset successful</h2>
        <Alert severity="success" sx={{ mb: 3 }}>
          Your password has been updated. Redirecting you to Sign In...
        </Alert>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <h2 className="text-2xl font-bold text-gray-900 dark:text-slate-100 mb-1">Set a new password</h2>
      <p className="text-sm text-gray-500 dark:text-slate-400 mb-6">
        Choose a strong password you haven&apos;t used before.
      </p>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {!token && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          No reset token was found in this link. Please use the link from your email, or
          request a new one.
        </Alert>
      )}

      <p className="text-xs font-semibold tracking-wide text-gray-500 dark:text-slate-400 mb-1.5">NEW PASSWORD</p>
      <TextField
        fullWidth
        type={showPassword ? 'text' : 'password'}
        name="newPassword"
        placeholder="Enter new password"
        value={form.newPassword}
        onChange={handleChange}
        sx={AUTH_INPUT_SX}
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <LockOutlined fontSize="small" />
            </InputAdornment>
          ),
          endAdornment: (
            <InputAdornment position="end">
              <IconButton onClick={() => setShowPassword((s) => !s)} edge="end" size="small">
                {showPassword ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
              </IconButton>
            </InputAdornment>
          ),
        }}
      />

      <p className="text-xs font-semibold tracking-wide text-gray-500 dark:text-slate-400 mt-4 mb-1.5">CONFIRM NEW PASSWORD</p>
      <TextField
        fullWidth
        type={showPassword ? 'text' : 'password'}
        name="confirmPassword"
        placeholder="Confirm new password"
        value={form.confirmPassword}
        onChange={handleChange}
        sx={AUTH_INPUT_SX}
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <LockOutlined fontSize="small" />
            </InputAdornment>
          ),
        }}
      />

      <Button
        type="submit"
        fullWidth
        variant="contained"
        size="large"
        disabled={loading}
        sx={{
          mt: 3,
          py: 1.4,
          ...(loading
            ? {
                '&.Mui-disabled': {
                  backgroundImage: 'linear-gradient(135deg, #6d28d9 0%, #8b5cf6 100%)',
                  color: '#ffffff',
                  opacity: 0.9,
                },
              }
            : {}),
        }}
      >
        {loading ? <CircularProgress size={22} sx={{ color: '#ffffff' }} /> : 'Reset Password'}
      </Button>

      <div className="text-center mt-5">
        <Link component={RouterLink} to="/login" underline="hover" fontSize="0.875rem">
          <ArrowBackOutlined fontSize="inherit" sx={{ verticalAlign: 'middle', mr: 0.5 }} />
          Back to Sign In
        </Link>
      </div>
    </form>
  );
}

export default ResetPassword;
