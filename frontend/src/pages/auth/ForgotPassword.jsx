/**
 * RETAILQ - Forgot Password Page
 * Submits an email to /auth/forgot-password. The backend always
 * responds with a generic success message (no user enumeration),
 * so this page shows the same confirmation regardless of whether
 * the email exists.
 */
import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { TextField, Button, Alert, Link, CircularProgress } from '@mui/material';
import { EmailOutlined, ArrowBackOutlined } from '@mui/icons-material';
import authApi from '../../api/auth.api';

function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!email) {
      setError('Email is required');
      return;
    }

    setLoading(true);
    try {
      await authApi.forgotPassword({ email });
      setSubmitted(true);
    } catch (err) {
      // Even on error we avoid leaking whether the account exists;
      // only surface genuine validation/rate-limit issues.
      setError(err.response?.data?.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  if (submitted) {
    return (
      <div>
        <h2 className="text-2xl font-bold text-gray-900 dark:text-slate-100 mb-3">Check your email</h2>
        <Alert severity="success" sx={{ mb: 3 }}>
          If an account exists for <strong>{email}</strong>, a password reset link has been
          sent. The link expires in 30 minutes.
        </Alert>
        <Link component={RouterLink} to="/login" underline="hover" fontSize="0.875rem">
          <ArrowBackOutlined fontSize="inherit" sx={{ verticalAlign: 'middle', mr: 0.5 }} />
          Back to Sign In
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <h2 className="text-2xl font-bold text-gray-900 dark:text-slate-100 mb-1">Forgot your password?</h2>
      <p className="text-sm text-gray-500 dark:text-slate-400 mb-6">
        Enter your account email and we&apos;ll send you a link to reset your password.
      </p>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      <TextField
        fullWidth
        label="Email Address"
        type="email"
        placeholder="you@retailq.com"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        margin="normal"
        InputProps={{
          startAdornment: <EmailOutlined fontSize="small" sx={{ mr: 1, color: 'text.secondary' }} />,
        }}
      />

      <Button
        type="submit"
        fullWidth
        variant="contained"
        size="large"
        disabled={loading}
        sx={{ mt: 3, py: 1.2 }}
      >
        {loading ? <CircularProgress size={22} color="inherit" /> : 'Send Reset Link'}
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

export default ForgotPassword;
