<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

// Health-чек для мониторинга — текстовый, без внешних ассетов. Штатный
// health: '/up' Laravel рендерит vendor-шаблон health-up.blade.php с
// <script src="https://cdn.jsdelivr.net/...">: антивирус хостера помечает
// такой файл как JS.Inject.MalwareDomains (ложное срабатывание на
// CDN-скрипт, см. docs/DEPLOY.md). Шаблон деплоем вычищается, ответ
// собирается здесь.
Route::get('/up', fn () => response('OK', 200));

// Собранный SPA раздаётся тем же Laravel (same origin): Vite пишет index.html
// и assets в public, все неизвестные пути (включая deep links досок и задач)
// отдают index.html — маршрутизация целиком клиентская.
Route::fallback(function (Request $request) {
    // /app — след прежней сборки (Vite base=/app/). Канонический адрес SPA —
    // корень, поэтому такой путь не должен открывать пустой экран.
    if ($request->is('app') || $request->is('app/*')) {
        abort(404);
    }

    // index.html в корне — новая сборка; app/index.html оставлен для
    // совместимости со старым артефактом деплоя.
    $indexPath = is_file(public_path('index.html'))
        ? public_path('index.html')
        : public_path('app/index.html');
    if (is_file($indexPath)) {
        return response()->file($indexPath, ['Content-Type' => 'text/html; charset=utf-8']);
    }

    return response('SPA build not found: public/index.html (run `npm run build` in frontend/)', 404);
});
