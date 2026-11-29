import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // Served at /ide in production (apps/server/src/app.ts), not the origin
  // root -- relative asset URLs resolve under whatever path loaded
  // index.html, same as apps/kiosk and apps/dashboard already do.
  base: './',
  // @vbe/ir, @vbe/compiler and @vbe/runtime-ref have no build step ("main"
  // points straight at src/*.ts) so Vite must transform them as source, not
  // pre-bundle them as opaque deps.
  optimizeDeps: {
    exclude: ['@vbe/ir', '@vbe/compiler', '@vbe/runtime-ref'],
  },
});
