import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative base so the build runs from any sub-folder of a (school) web server.
  base: './',
  server: { host: true },
  build: { target: 'es2020', chunkSizeWarningLimit: 1500 },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
