<?php

use App\Http\Controllers\AuthController;
use App\Http\Controllers\BoardController;
use App\Http\Controllers\ProfileController;
use Illuminate\Support\Facades\Route;

// Все endpoints — под cookie-сессии и CSRF (группа spa). Ошибки валидации
// возвращаются кодами (name_taken, invalid_credentials, …) — перевод на
// стороне фронтенда. GET /api/user — boot-проверка сессии: она же выдаёт
// XSRF-TOKEN cookie для последующих POST/PUT/PATCH/DELETE.
Route::middleware('spa')->group(function () {
    Route::get('/csrf', fn () => response()->noContent());

    Route::post('/register', [AuthController::class, 'register'])->middleware('throttle:auth');
    Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:auth');

    Route::middleware('auth')->group(function () {
        Route::post('/logout', [AuthController::class, 'logout']);
        Route::get('/user', [AuthController::class, 'me']);

        Route::get('/board', [BoardController::class, 'show']);
        Route::put('/board', [BoardController::class, 'update']);
        Route::patch('/profile', [ProfileController::class, 'update']);
        Route::delete('/account', [ProfileController::class, 'destroy']);
    });
});
