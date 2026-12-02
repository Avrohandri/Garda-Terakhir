/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base so the build also works inside Capacitor (M8).
  base: './',
  server: {
    port: 5173,
    strictPort: true,
    // Expose on LAN so the game can be opened on a phone during development.
    host: true,
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1200,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
