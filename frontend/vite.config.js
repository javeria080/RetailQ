import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// RETAILQ Frontend - Vite Configuration
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    // Allow importing the repo-wide ../shared folder (role constants) from outside the frontend root.
    fs: { allow: ['..'] },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
