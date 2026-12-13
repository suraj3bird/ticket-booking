import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  // API_URL lets the dev server point at an API on another port or host.
  const { API_URL = 'http://localhost:3000' } = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react()],
    server: {
      // Same-origin /api calls in dev, so no CORS setup is needed on the API.
      proxy: { '/api': API_URL },
    },
  };
});
