import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    // Same-origin /api calls in dev, so no CORS setup is needed on the API.
    proxy: { '/api': 'http://localhost:3000' },
  },
});
