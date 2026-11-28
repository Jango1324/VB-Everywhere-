import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // @vbe/ir has no build step (its "main" points straight at src/index.ts) so
  // Vite must transform it as source, not pre-bundle it as an opaque dep.
  optimizeDeps: {
    exclude: ['@vbe/ir'],
  },
});
