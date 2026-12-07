import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development the Vite server proxies /api to NestJS, so the browser sees ONE origin
// (http://localhost:5173) — the same as production, where NestJS serves the built files.
// No secrets ever reach the frontend bundle: it only knows the relative path "/api".
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': { target: 'http://localhost:3000', changeOrigin: false } },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        // Long-lived vendor chunks: app deploys don't invalidate cached library code.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (/[\/](antd|@ant-design|rc-[^\/]+|@rc-component)[\/]/.test(id)) return 'antd';
          if (/[\/](react|react-dom|react-router|react-router-dom|scheduler)[\/]/.test(id)) return 'react';
          return 'vendor';
        },
      },
    },
    chunkSizeWarningLimit: 1200,
  },
});
