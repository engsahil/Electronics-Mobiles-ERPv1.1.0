import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Frontend-only build: static assets served by Vercel (see vercel.json).
// No API proxy, no backend — all data lives in the browser (localStorage).
export default defineConfig({
  plugins: [react()],
  // Accept the Arena preview host as well as local dev hosts. Production
  // hosting is Vercel static, which ignores dev-server settings.
  server: { host: '0.0.0.0', port: 5173, allowedHosts: true as unknown as string[] },
  preview: { host: '0.0.0.0', port: 4173, allowedHosts: true as unknown as string[] },
  build: {
    target: 'es2020',
    sourcemap: false,
    chunkSizeWarningLimit: 600,
  },
});
