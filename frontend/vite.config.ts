import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Сборка живёт в backend/public/app (соседняя папка репозитория) и раздаётся
// Laravel-фолбэком с ЛЮБОГО пути (включая / и глубокие ссылки досок/задач):
// база должна быть абсолютной, иначе относительные ./assets резолвятся от
// адреса страницы и промахиваются мимо /app/assets. В dev база относительная —
// Vite отдаёт приложение от корня. Подпуть развёртывания (например
// /thedachnik на общем хостинге) задаётся
// VITE_BASE=/thedachnik/app/ npm run build — вместе с VITE_API_BASE=/thedachnik/api
// (см. docs/DEPLOY.md), дефолты оставляют деплой в корень домена.
export default defineConfig(({ command }) => ({
  plugins: [react()],
  base: process.env.VITE_BASE ?? (command === 'build' ? '/app/' : './'),
  build: {
    outDir: '../backend/public/app',
    emptyOutDir: true,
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
