import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
const backendTarget = "http://backend:8000"

export default defineConfig({
  plugins: [react(), tailwindcss()],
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
