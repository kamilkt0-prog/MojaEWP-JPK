import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/icon.svg'],
      manifest: {
        name: 'MojaEWP-JPK — Ewidencja Przychodów i JPK_EWP(4)',
        short_name: 'MojaEWP-JPK',
        description:
          'Lokalna aplikacja PWA do prowadzenia Ewidencji Przychodów na ryczałcie i generowania plików XML JPK_EWP(4).',
        theme_color: '#0F2942',
        background_color: '#F8FAFC',
        display: 'standalone',
        lang: 'pl',
        start_url: '/',
        icons: [
          {
            src: '/icons/icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
      },
    }),
  ],
  server: {
    port: 5173,
    strictPort: false,
  },
});
