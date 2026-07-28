import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Um único .env na raiz serve o backend e o frontend. O Vite só expõe as
  // variáveis com prefixo VITE_, então AI_API_KEY nunca entra no bundle.
  envDir: '../..',
  server: {
    port: 5173,
    fs: {
      // Os ícones moram na raiz do monorepo; sem isso o dev server e o
      // Vitest negam o import com "Denied ID".
      allow: ['../..'],
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
    css: false,
  },
});
