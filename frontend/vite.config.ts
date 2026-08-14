import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
const backendTarget = "http://backend:8000"

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      // Service worker only matters for the built app served behind Caddy —
      // skip it in the Docker dev server to avoid caching interfering with HMR.
      devOptions: { enabled: false },
      manifest: {
        name: 'Munin OS',
        short_name: 'Muninn',
        description: 'Personal AI task manager',
        start_url: '/',
        display: 'standalone',
        background_color: '#06080c',
        theme_color: '#06080c',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  server: {
    host: true,
    proxy: {
      "/actionables": backendTarget,
      "/chat": backendTarget,
      "/inbox": backendTarget,
      "/initial": backendTarget,
      "/dashboard": backendTarget,
      "/tasks": backendTarget,
      "/review": backendTarget,
      "/log-entries": backendTarget,
      "/quests": backendTarget,
      "/ai-calls": backendTarget,
      "/jobs": backendTarget,
      "/gamification": backendTarget,
      "/skill-trees": backendTarget,
      "/skills": backendTarget,
      "/resources": backendTarget,
    },
  },
})
