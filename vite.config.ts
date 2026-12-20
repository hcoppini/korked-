import { defineConfig } from 'vite';

export default defineConfig({
  // Use relative asset paths so builds work on Poki subpath CDN, Vercel, and local preview
  base: './',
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
