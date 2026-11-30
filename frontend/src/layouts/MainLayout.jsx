/**
 * RETAILQ - Main Application Layout
 * Sidebar + content shell wrapping all authenticated pages. Includes
 * the app-wide dark mode toggle (see context/ThemeModeContext.jsx).
 * User identity + sign out live in the sidebar's profile card, so
 * this top bar stays minimal - each page supplies its own heading.
 *
 * Responsive: below the `lg` breakpoint the sidebar becomes a drawer,
 * opened from the hamburger button in the top bar.
 */
import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { IconButton, Tooltip } from '@mui/material';
import DarkModeOutlinedIcon from '@mui/icons-material/DarkModeOutlined';
import LightModeOutlinedIcon from '@mui/icons-material/LightModeOutlined';
import MenuOutlinedIcon from '@mui/icons-material/MenuOutlined';
import Sidebar from '../components/common/Sidebar.jsx';
import { useThemeMode } from '../context/ThemeModeContext.jsx';
import { ChatAssistantProvider } from '../context/ChatAssistantContext.jsx';
import ChatWidget from '../components/assistant/ChatWidget.jsx';

function MainLayout() {
  const { isDark, toggleMode } = useThemeMode();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  return (
    <ChatAssistantProvider>
      <div className="flex min-h-screen bg-[#faf9fd] dark:bg-slate-900 transition-colors">
        <Sidebar mobileOpen={mobileNavOpen} onMobileClose={() => setMobileNavOpen(false)} />
        <div className="flex-1 min-w-0 flex flex-col">
          <header className="h-14 flex items-center justify-between lg:justify-end px-4 sm:px-6 shrink-0">
            <IconButton
              onClick={() => setMobileNavOpen(true)}
              size="small"
              aria-label="Open navigation menu"
              className="lg:!hidden !text-gray-500 dark:!text-slate-400"
            >
              <MenuOutlinedIcon />
            </IconButton>
            <Tooltip title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}>
              <IconButton onClick={toggleMode} size="small" className="!text-gray-500 dark:!text-slate-400">
                {isDark ? <LightModeOutlinedIcon fontSize="small" /> : <DarkModeOutlinedIcon fontSize="small" />}
              </IconButton>
            </Tooltip>
          </header>
          <main className="flex-1 min-w-0 px-4 sm:px-6 pb-24">
            <Outlet />
          </main>
        </div>

        {/* AI Assistant: global floating chat, available on every authenticated page */}
        <ChatWidget />
      </div>
    </ChatAssistantProvider>
  );
}

export default MainLayout;
