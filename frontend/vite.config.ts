import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/chat": "http://localhost:8000",
      "/inbox": "http://localhost:8000",
      "/initial": "http://localhost:8000",
      "/dashboard": "http://localhost:8000",
      "/tasks": "http://localhost:8000",
      "/review": "http://localhost:8000",
      "/log-entries": "http://localhost:8000",
      "/quests": "http://localhost:8000",
      "/ai-calls": "http://localhost:8000",
      "/jobs": "http://localhost:8000",
      "/gamification": "http://localhost:8000",
      "/skill-trees": "http://localhost:8000",
      "/skills": "http://localhost:8000",
      "/resources": "http://localhost:8000",
    },
  },
})
