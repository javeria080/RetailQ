/**
 * RETAILQ - 404 Not Found Page
 */
import { Link as RouterLink } from 'react-router-dom';
import { Button } from '@mui/material';
import HomeOutlinedIcon from '@mui/icons-material/HomeOutlined';
import useAuth from '../../hooks/useAuth';
import Logo from '../../components/common/Logo.jsx';

function NotFoundPage() {
  const { isAuthenticated } = useAuth();

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6 bg-[#faf9fd] dark:bg-slate-900 text-center">
      <div className="mb-6">
        <Logo />
      </div>
      <p className="text-6xl font-extrabold text-primary-600 dark:text-primary-400">404</p>
      <h1 className="mt-3 text-2xl font-bold text-gray-900 dark:text-slate-100">Page not found</h1>
      <p className="mt-2 text-sm text-gray-500 dark:text-slate-400 max-w-md">
        The page you&apos;re looking for doesn&apos;t exist or may have been moved.
      </p>
      <div className="mt-6">
        <Button
          component={RouterLink}
          to={isAuthenticated ? '/dashboard' : '/login'}
          variant="contained"
          startIcon={<HomeOutlinedIcon />}
        >
          {isAuthenticated ? 'Back to Dashboard' : 'Back to Sign In'}
        </Button>
      </div>
    </div>
  );
}

export default NotFoundPage;
