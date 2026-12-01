/**
 * RETAILQ - Login Page
 * Renders inside AuthLayout's white right-hand panel (see
 * layouts/AuthLayout.jsx for the purple hero panel).
 */
import { useRef, useState } from 'react';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { TextField, Button, InputAdornment, IconButton, Link, CircularProgress } from '@mui/material';
import { Visibility, VisibilityOff } from '@mui/icons-material';
import AdminPanelSettingsOutlinedIcon from '@mui/icons-material/AdminPanelSettingsOutlined';
import BarChartOutlinedIcon from '@mui/icons-material/BarChartOutlined';
import PaidOutlinedIcon from '@mui/icons-material/PaidOutlined';
import useAuth from '../../hooks/useAuth';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const DEMO_ACCOUNTS = [
  { label: 'Admin', email: 'admin@retailq.com', password: 'Admin@12345', icon: AdminPanelSettingsOutlinedIcon, tint: 'text-sky-500' },
  { label: 'Manager', email: 'manager@retailq.com', password: 'Manager@12345', icon: BarChartOutlinedIcon, tint: 'text-primary-600' },
  { label: 'Cashier', email: 'cashier@retailq.com', password: 'Cashier@12345', icon: PaidOutlinedIcon, tint: 'text-amber-500' },
];

function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const submittingRef = useRef(false);

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
    if (errors[e.target.name]) {
      setErrors((prev) => ({ ...prev, [e.target.name]: '' }));
    }
  };

  const submitCredentials = async (credentials) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    toast.dismiss('login-error');
    setErrors({});
    setLoading(true);
    try {
      await login({
        email: credentials.email.trim(),
        password: credentials.password,
      });
      navigate('/dashboard');
    } catch (err) {
      const serverMessage = err.response?.data?.message;
      const message = serverMessage
        || (!err.response
          ? 'Unable to connect to the RETAILQ server. Make sure the backend is running on port 5000.'
          : 'Login failed. Please try again.');
      toast.error(message, { id: 'login-error' });
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submittingRef.current) return;

    const trimmedEmail = form.email.trim();
    const validationErrors = {};
    if (!trimmedEmail) {
      validationErrors.email = 'Email is required';
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      validationErrors.email = 'Please enter a valid email address';
    }
    if (!form.password) {
      validationErrors.password = 'Password is required';
    }
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    submitCredentials({ email: trimmedEmail, password: form.password });
  };

  const handleDemoLogin = (account) => {
    if (submittingRef.current) return;
    const credentials = { email: account.email, password: account.password };
    setForm(credentials);
    setErrors({});
    submitCredentials(credentials);
  };

  return (
    <div>
      <h2 className="text-3xl font-bold text-gray-900 dark:text-slate-100">Welcome back</h2>
      <p className="text-sm text-gray-500 dark:text-slate-400 mt-1.5 mb-8">Sign in to your AI Vision dashboard</p>

      <form onSubmit={handleSubmit} noValidate>
        <p className="text-xs font-semibold tracking-wide text-gray-500 dark:text-slate-400 mb-1.5">EMAIL</p>
        <TextField
          fullWidth
          type="email"
          name="email"
          placeholder="Enter your email"
          value={form.email}
          onChange={handleChange}
          error={!!errors.email}
          helperText={errors.email}
          className="mb-1"
          sx={{
            '& .MuiOutlinedInput-root': {
              bgcolor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(139,92,246,0.08)' : '#f5f3ff'),
              '& fieldset': { borderColor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(139,92,246,0.25)' : '#ede9fe') },
            },
          }}
        />

        <p className="text-xs font-semibold tracking-wide text-gray-500 dark:text-slate-400 mt-4 mb-1.5">PASSWORD</p>
        <TextField
          fullWidth
          type={showPassword ? 'text' : 'password'}
          name="password"
          placeholder="Enter your password"
          value={form.password}
          onChange={handleChange}
          error={!!errors.password}
          helperText={errors.password}
          sx={{
            '& .MuiOutlinedInput-root': {
              bgcolor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(139,92,246,0.08)' : '#f5f3ff'),
              '& fieldset': { borderColor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(139,92,246,0.25)' : '#ede9fe') },
            },
          }}
          InputProps={{
            endAdornment: (
              <InputAdornment position="end">
                <IconButton onClick={() => setShowPassword((s) => !s)} edge="end" size="small">
                  {showPassword ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                </IconButton>
              </InputAdornment>
            ),
          }}
        />

        <div className="flex justify-end mt-2 mb-1">
          <Link component={RouterLink} to="/forgot-password" underline="hover" fontSize="0.8125rem">
            Forgot password?
          </Link>
        </div>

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
          {loading ? <CircularProgress size={22} sx={{ color: '#ffffff' }} /> : 'Sign In →'}
        </Button>
      </form>

      <div className="mt-8">
        <div className="flex items-center gap-3">
          <span className="flex-1 h-px bg-gray-200 dark:bg-slate-700" />
          <span className="text-xs text-gray-400 dark:text-slate-500">Quick demo login</span>
          <span className="flex-1 h-px bg-gray-200 dark:bg-slate-700" />
        </div>

        <div className="grid grid-cols-3 gap-3 mt-4">
          {DEMO_ACCOUNTS.map((account) => (
            <button
              key={account.label}
              type="button"
              disabled={loading}
              onClick={() => handleDemoLogin(account)}
              className="flex flex-col items-center gap-1.5 py-3.5 rounded-xl border border-gray-200 dark:border-slate-700 hover:border-primary-300 hover:bg-primary-50 dark:hover:bg-primary-500/10 transition disabled:opacity-50"
            >
              <account.icon className={account.tint} fontSize="small" />
              <span className="text-xs font-medium text-gray-700 dark:text-slate-300">{account.label}</span>
            </button>
          ))}
        </div>
      </div>

      <p className="text-xs text-gray-400 dark:text-slate-500 mt-8 text-center">
        retailQ &middot; AI Computer Vision Platform
      </p>
    </div>
  );
}

export default Login;
