import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// In development the API runs on :4000. In production nginx does the same job (see nginx.conf).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:4000',
      '/socket.io': { target: 'http://localhost:4000', ws: true },
    },
  },
});
