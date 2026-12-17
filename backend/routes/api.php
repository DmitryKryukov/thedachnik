<?php

use App\Http\Controllers\AuthController;
use App\Http\Controllers\BoardController;
use App\Http\Controllers\McpTokenController;
use App\Http\Controllers\ProfileController;
use Illuminate\Support\Facades\Route;

// Все endpoints — под cookie-сессии и CSRF (группа spa). Ошибки валидации
// возвращаются кодами (name_taken, invalid_credentials, …) — перевод на
// стороне фронтенда.
//
// GET /api/user — boot-проверка сессии: она же выдаёт XSRF-TOKEN cookie для
// последующих POST/PUT/PATCH/DELETE. Поэтому роут НЕ завёрнут в `auth`:
// middleware `auth` отвечает 401 исключением, а ответ, построенный из
// исключения, не проходит через добавление XSRF-TOKEN cookie — и первый же
// мутирующий запрос получает 419 («ошибка сервера» на фронте). Вместо этого
// контроллер сам возвращает 401 обычным JSON, а cookie выдаётся всегда.
Route::middleware('spa')->group(function () {
    Route::get('/csrf', fn () => response()->noContent());
    Route::get('/user', [AuthController::class, 'me']);

    Route::post('/register', [AuthController::class, 'register'])->middleware('throttle:auth');
    Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:auth');

    Route::middleware('auth')->group(function () {
        Route::post('/logout', [AuthController::class, 'logout']);

        Route::get('/board', [BoardController::class, 'show']);
        Route::put('/board', [BoardController::class, 'update']);
        // Живая синхронизация (doc.patch): дельты и пакеты операций.
        Route::get('/board/ops', [BoardController::class, 'opsIndex']);
        Route::post('/board/ops', [BoardController::class, 'opsStore']);
        Route::patch('/profile', [ProfileController::class, 'update']);
        Route::delete('/account', [ProfileController::class, 'destroy']);

        // Персональные токены MCP (секрет возвращается один раз, при создании).
        Route::get('/mcp-tokens', [McpTokenController::class, 'index']);
        Route::post('/mcp-tokens', [McpTokenController::class, 'store']);
        Route::delete('/mcp-tokens/{id}', [McpTokenController::class, 'destroy']);
    });
});
