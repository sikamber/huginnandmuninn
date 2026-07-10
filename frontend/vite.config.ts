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
    },
  },
})
