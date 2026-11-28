import { defineConfig } from 'vite';
import legacy from '@vitejs/plugin-legacy';

export default defineConfig({
  plugins: [
    legacy({
      targets: [
        'Chrome >= 49',
        'Android >= 5',
        'Samsung >= 4',
      ],
      renderLegacyChunks: true,
      modernPolyfills: true,
    }),
  ],
  server: {
    host: '0.0.0.0',
    port: 5174,
  },
  preview: {
    host: '0.0.0.0',
    port: 5174,
  },
  base: './',
});