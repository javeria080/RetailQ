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
import { Button, IconButton, Tooltip } from '@mui/material';
import DarkModeOutlinedIcon from '@mui/icons-material/DarkModeOutlined';
import LightModeOutlinedIcon from '@mui/icons-material/LightModeOutlined';
import MenuOutlinedIcon from '@mui/icons-material/MenuOutlined';
import SmartToyOutlinedIcon from '@mui/icons-material/SmartToyOutlined';
import Sidebar from '../components/common/Sidebar.jsx';
import HeaderNotificationsMenu from '../components/common/HeaderNotificationsMenu.jsx';
import { useThemeMode } from '../context/ThemeModeContext.jsx';
import { ChatAssistantProvider, useChatAssistant } from '../context/ChatAssistantContext.jsx';
import ChatWidget from '../components/assistant/ChatWidget.jsx';

function TopBar({ onOpenNav }) {
  const { isDark, toggleMode } = useThemeMode();
  const { openChat } = useChatAssistant();

  return (
    <header className="h-14 flex items-center justify-between lg:justify-end px-4 sm:px-6 shrink-0 gap-2">
      <IconButton
        onClick={onOpenNav}
        size="small"
        aria-label="Open navigation menu"
        className="lg:!hidden !text-gray-500 dark:!text-slate-400"
      >
        <MenuOutlinedIcon />
      </IconButton>

      <div className="flex items-center gap-2 ml-auto">
        <Tooltip title="Ask RETAILQ AI Assistant">
          <Button
            size="small"
            variant="outlined"
            startIcon={<SmartToyOutlinedIcon fontSize="small" />}
            onClick={openChat}
            aria-label="Open AI Assistant"
            className="!text-xs whitespace-nowrap"
          >
            AI Assistant
          </Button>
        </Tooltip>
        <HeaderNotificationsMenu />
        <Tooltip title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}>
          <IconButton onClick={toggleMode} size="small" aria-label="Toggle theme" className="!text-gray-500 dark:!text-slate-400">
            {isDark ? <LightModeOutlinedIcon fontSize="small" /> : <DarkModeOutlinedIcon fontSize="small" />}
          </IconButton>
        </Tooltip>
      </div>
    </header>
  );
}

function MainLayout() {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  return (
    <ChatAssistantProvider>
      <div className="flex min-h-screen bg-[#faf9fd] dark:bg-slate-900 transition-colors">
        <Sidebar mobileOpen={mobileNavOpen} onMobileClose={() => setMobileNavOpen(false)} />
        <div className="flex-1 min-w-0 flex flex-col">
          <TopBar onOpenNav={() => setMobileNavOpen(true)} />
          <main className="flex-1 min-w-0 px-4 sm:px-6 pb-10">
            <Outlet />
          </main>
        </div>

        {/* AI Assistant drawer, triggered from the top bar without overlapping page controls */}
        <ChatWidget />
      </div>
    </ChatAssistantProvider>
  );
}

export default MainLayout;
