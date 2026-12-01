/**
 * RETAILQ - Material UI Theme ("AI Vision" purple theme)
 * Colors are kept in sync with tailwind.config.js `primary` palette
 * so MUI components (TextField, Button, Alert...) and Tailwind
 * utility classes look consistent across the app, in both light and
 * dark mode (see context/ThemeModeContext.jsx).
 */
import { createTheme } from '@mui/material/styles';

function buildMuiTheme(mode = 'light') {
  const isDark = mode === 'dark';

  return createTheme({
    palette: {
      mode,
      primary: {
        light: '#a78bfa',
        main: '#7c3aed',
        dark: '#5b21b6',
        contrastText: '#ffffff',
      },
      success: { main: '#16a34a' },
      warning: { main: '#d97706' },
      error: { main: '#dc2626' },
      info: { main: '#8b5cf6' },
      background: {
        default: isDark ? '#0f172a' : '#faf9fd',
        paper: isDark ? '#1e293b' : '#ffffff',
      },
      divider: isDark ? '#334155' : '#e5e7eb',
    },
    shape: {
      borderRadius: 14,
    },
    typography: {
      fontFamily: [
        'Inter',
        '-apple-system',
        'BlinkMacSystemFont',
        '"Segoe UI"',
        'Roboto',
        'Arial',
        'sans-serif',
      ].join(','),
      h1: { fontWeight: 700 },
      h2: { fontWeight: 700 },
      h3: { fontWeight: 700 },
      h4: { fontWeight: 700 },
      h5: { fontWeight: 700 },
      h6: { fontWeight: 700 },
    },
    components: {
      MuiButton: {
        styleOverrides: {
          root: {
            textTransform: 'none',
            fontWeight: 600,
            borderRadius: 999,
          },
          containedPrimary: {
            backgroundImage: 'linear-gradient(135deg, #6d28d9 0%, #8b5cf6 100%)',
            boxShadow: '0 8px 20px -6px rgba(124, 58, 237, 0.45)',
            '&:hover': {
              backgroundImage: 'linear-gradient(135deg, #5b21b6 0%, #7c3aed 100%)',
              boxShadow: '0 10px 24px -6px rgba(124, 58, 237, 0.55)',
            },
            '&.Mui-disabled': {
              backgroundImage: 'none',
              backgroundColor: isDark ? 'rgba(139, 92, 246, 0.24)' : '#e9d5ff',
              color: isDark ? '#e2e8f0' : '#4c1d95',
              boxShadow: 'none',
            },
          },
        },
      },
      MuiTextField: {
        defaultProps: {
          variant: 'outlined',
          size: 'medium',
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            borderRadius: 12,
          },
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: {
            backgroundImage: 'none',
          },
        },
      },
      MuiChip: {
        styleOverrides: {
          root: {
            fontWeight: 600,
          },
        },
      },
    },
  });
}

export default buildMuiTheme;

