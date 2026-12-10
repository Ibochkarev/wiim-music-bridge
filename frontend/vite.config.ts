import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

// The SPA is served by the Node bridge in production; Vite only serves it
// during development and proxies API/DLNA endpoints to the bridge.
export default defineConfig({
  plugins: [vue()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    proxy: {
      '/admin': 'http://127.0.0.1:8899',
      '/api': 'http://127.0.0.1:8899',
      '/device.xml': 'http://127.0.0.1:8899',
      '/healthz': 'http://127.0.0.1:8899',
    },
  },
});
