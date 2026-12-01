/**
 * RETAILQ - Application Entry Point
 */
import React, { useMemo } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { ThemeProvider, CssBaseline } from '@mui/material';
import App from './App.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { ThemeModeProvider, useThemeMode } from './context/ThemeModeContext.jsx';
import buildMuiTheme from './theme/muiTheme.js';
import './styles/index.css';

/** Builds the MUI theme from the current light/dark mode before rendering the app. */
function Root() {
  const { mode } = useThemeMode();
  const muiTheme = useMemo(() => buildMuiTheme(mode), [mode]);

  return (
    <ThemeProvider theme={muiTheme}>
      <CssBaseline />
      <BrowserRouter>
        <AuthProvider>
          <App />
          <Toaster position="top-right" containerStyle={{ top: 64, right: 16 }} />
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ThemeModeProvider>
      <Root />
    </ThemeModeProvider>
  </React.StrictMode>
);
