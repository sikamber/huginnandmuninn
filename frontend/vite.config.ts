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
    // Prefix allowlist — anything not listed here is served as the SPA's own
    // index.html instead of reaching the backend, so the fetch "succeeds" and
    // then dies on JSON parsing. Production hands *everything* to the backend
    // (Caddy is a blanket reverse_proxy), so a missing entry here is invisible
    // outside dev: every new top-level API path in main.py must be added.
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
      "/quest-lines": backendTarget,
      "/subjects": backendTarget,
      "/gm-notes": backendTarget,
      "/ai-calls": backendTarget,
      "/jobs": backendTarget,
      "/gamification": backendTarget,
      "/classes": backendTarget,
      "/skill-trees": backendTarget,
      "/skills": backendTarget,
      "/resources": backendTarget,
      "/rewards": backendTarget,
      "/time-events": backendTarget,
      "/recurring-time-event-templates": backendTarget,
      "/trigger-events": backendTarget,
      "/recurring-task-templates": backendTarget,
      "/recreate-rules": backendTarget,
      "/export": backendTarget,
      "/import": backendTarget,
    },
  },
})
