import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Target Study',
        short_name: 'Target',
        description: 'A focused preparation workspace',
        theme_color: '#10120f',
        background_color: '#10120f',
        display: 'standalone',
        start_url: '/',
        icons: []
      },
      workbox: { navigateFallback: '/index.html' }
    })
  ],
  test: { environment: 'jsdom', setupFiles: './tests/setup.ts' }
});