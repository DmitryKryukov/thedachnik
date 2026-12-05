<?php

use Illuminate\Support\Facades\Route;

// Health-чек для мониторинга — текстовый, без внешних ассетов. Штатный
// health: '/up' Laravel рендерит vendor-шаблон health-up.blade.php с
// <script src="https://cdn.jsdelivr.net/...">: антивирус хостера помечает
// такой файл как JS.Inject.MalwareDomains (ложное срабатывание на
// CDN-скрипт, см. docs/DEPLOY.md). Шаблон деплоем вычищается, ответ
// собирается здесь.
Route::get('/up', fn () => response('OK', 200));

// Собранный SPA раздаётся тем же Laravel (same origin): Vite пишет сборку в
// public/app, все неизвестные пути (включая deep links досок и задач) отдают
// index.html — маршрутизация целиком клиентская.
Route::fallback(function () {
    $indexPath = public_path('app/index.html');
    if (is_file($indexPath)) {
        return response()->file($indexPath, ['Content-Type' => 'text/html; charset=utf-8']);
    }

    return response('SPA build not found: public/app/index.html (run `npm run build` in frontend/)', 404);
});
