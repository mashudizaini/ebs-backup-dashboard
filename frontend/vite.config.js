import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 28201,
    strictPort: true,
    // Proxy /api → backend container
    proxy: {
      '/api': {
        target: 'http://backend:28200',
        changeOrigin: true,
        // Untuk dev di luar Docker (langsung di host), uncomment ini:
        // target: 'http://localhost:28200',
      },
    },
    // HMR fix untuk Docker bind mount
    watch: {
      usePolling: true,
      interval: 500,
    },
  },
});
