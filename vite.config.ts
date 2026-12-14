import { defineConfig } from 'vite';

export default defineConfig({
  // Use relative asset paths for Poki iframe CDN builds when POKI_BUILD=1
  base: process.env.POKI_BUILD === '1' ? './' : '/',
  server: {
    proxy: {
      '/ws': {
        target: 'ws://127.0.0.1:3001',
        ws: true,
        changeOrigin: true,
      },
      '/api': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
    },
  },
});
