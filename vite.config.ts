import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Relative asset paths work on both the custom domain root and GitHub Pages project URL.
  base: './',
  server: { host: '0.0.0.0' }
});