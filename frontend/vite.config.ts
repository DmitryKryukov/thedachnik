import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Сборка живёт в backend/public (index.html + assets) и раздаётся Laravel с
// того же origin: база абсолютная, иначе относительные ./assets резолвятся от
// адреса страницы. В dev база относительная — Vite отдаёт приложение от корня.
// Подпуть развёртывания (например /thedachnik на общем хостинге) задаётся
// VITE_BASE=/thedachnik/ npm run build — вместе с
// VITE_API_BASE=/thedachnik/api (см. docs/DEPLOY.md). Дефолт — корень домена,
// без сегмента /app.
const publicDir = resolve(process.cwd(), '../backend/public');

export default defineConfig(({ command }) => ({
  plugins: [
    react(),
    {
      // emptyOutDir здесь нельзя: в backend/public лежат index.php и .htaccess,
      // их удалять нельзя. Чистим только то, что создаёт Vite.
      name: 'clean-spa-build',
      apply: 'build',
      buildStart() {
        rmSync(resolve(publicDir, 'assets'), { recursive: true, force: true });
        rmSync(resolve(publicDir, 'index.html'), { force: true });
      },
    },
  ],
  base: process.env.VITE_BASE ?? (command === 'build' ? '/' : './'),
  build: {
    outDir: '../backend/public',
    emptyOutDir: false,
  },
  server: {
    open: true,
    proxy: {
      // Dev: cookie-сессии и API живут на artisan-сервере :8000; браузерные
      // тесты подменяют цель через BACKEND_URL.
      '/api': {
        target: process.env.BACKEND_URL ?? 'http://localhost:8000',
        changeOrigin: false,
      },
    },
  },
}));
