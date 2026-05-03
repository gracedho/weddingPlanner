import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],

  // === GitHub Pages deployment ===
  // If you're deploying to a project page (e.g. https://username.github.io/wedding-tracker/),
  // uncomment and adjust the line below to match your repo name. Leave it commented for
  // root-domain deployments (Vercel, Netlify, custom domains, or username.github.io).
  // base: '/wedding-tracker/',

  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
