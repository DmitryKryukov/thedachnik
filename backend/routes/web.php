<?php

use Illuminate\Support\Facades\Route;

// Собранный SPA раздаётся тем же Laravel (same origin): Vite пишет сборку в
// public/app, все неизвестные пути (включая /notifications) отдают
// index.html — маршрутизация целиком клиентская.
Route::fallback(function () {
    $indexPath = public_path('app/index.html');
    if (is_file($indexPath)) {
        return response()->file($indexPath, ['Content-Type' => 'text/html; charset=utf-8']);
    }

    return response('SPA build not found: public/app/index.html (run `npm run build` in frontend/)', 404);
});
