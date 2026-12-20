/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    // Same-origin API, as in production where CloudFront routes /api/* to API Gateway.
    // The browser only ever talks to the Vite dev server, so no CORS is needed.
    proxy: {
      '/api': 'http://localhost:4000',
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    // Vitest blanks CSS by default; the contrast test reads tokens.css as text (`?raw`).
    css: { include: [/styles\/tokens\.css/] },
  },
});
