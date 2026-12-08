import { defineConfig } from 'vite';

export default defineConfig({
  // Відносні шляхи: збірку можна розмістити в будь-якій теці на будь-якому сервері
  base: './',
  server: { port: 5173 },
  build: { outDir: 'dist', chunkSizeWarningLimit: 1500 },
});
