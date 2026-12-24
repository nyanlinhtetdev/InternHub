/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  define: mode === 'test' ? {
    'import.meta.env.VITE_API_URL': JSON.stringify('https://internhub.test/api'),
  } : {},
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    restoreMocks: true,
    // Each jsdom worker loads the full app; avoid CPU/memory contention in full runs.
    maxWorkers: 4,
  },
  devtools: {
    // Remove this apply property to enable devtools for build as well
    apply: 'serve',
  },
  plugins: [react(), tailwindcss()],
}))
