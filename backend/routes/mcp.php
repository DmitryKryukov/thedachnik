<?php

use App\Http\Controllers\McpController;
use App\Http\Middleware\McpAuth;
use Illuminate\Support\Facades\Route;

// MCP-транспорт (Streamable HTTP, stateless-режим: POST/JSON-ответ, без
// долгоживущих SSE — маршрут обязан работать и на shared hosting/CGI).
// Аутентификация — Bearer-токен (McpAuth), не cookie-сессия и не CSRF.
Route::prefix('mcp')->middleware(['throttle:mcp', McpAuth::class])->group(function () {
    Route::post('/', [McpController::class, 'handle']);
    Route::get('/', [McpController::class, 'unsupported']);
    Route::delete('/', [McpController::class, 'unsupported']);
});
