import { defineConfig } from 'vite';
import type { ProxyOptions } from 'vite';
import vue from '@vitejs/plugin-vue';

const BACKEND = 'http://127.0.0.1:8899';

/**
 * The bridge rejects mutating requests whose Origin host differs from the
 * Host header (CSRF guard). In dev the page origin is :5173 while the proxy
 * forwards to :8899, so rewrite Origin to the backend origin too, otherwise
 * every POST (play, add station, …) fails with 403 in dev.
 */
function devProxy(): ProxyOptions {
  return {
    target: BACKEND,
    changeOrigin: true,
    headers: { origin: BACKEND },
  };
}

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
      '/admin': devProxy(),
      '/api': devProxy(),
      '/device.xml': devProxy(),
      '/healthz': devProxy(),
    },
  },
});
