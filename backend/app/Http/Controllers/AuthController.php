<?php

namespace App\Http\Controllers;

use App\Http\Requests\LoginRequest;
use App\Http\Requests\RegisterRequest;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;

class AuthController extends Controller
{
    public function register(RegisterRequest $request): JsonResponse
    {
        $name = trim($request->input('name'));
        if ($name === '') {
            return $this->fieldError('name', 'name_required');
        }
        if ($this->nameTaken($name)) {
            return $this->fieldError('name', 'name_taken');
        }
        $user = User::create([
            'name' => $name,
            // 'hashed' cast на модели шифрует код при записи.
            'password' => $request->input('code'),
        ]);

        Auth::guard('web')->login($user);
        $request->session()->regenerate();

        return response()->json(['user' => ['name' => $user->name]], 201);
    }

    public function login(LoginRequest $request): JsonResponse
    {
        $name = trim($request->input('name'));
        $user = User::findByNameCi($name);
        // Общая ошибка для «нет пользователя» и «неверный код»: без
        // перечисления имён.
        if (! $user || ! Hash::check($request->input('code'), $user->password)) {
            return $this->fieldError('code', 'invalid_credentials');
        }

        Auth::guard('web')->login($user);
        $request->session()->regenerate();

        return response()->json(['user' => ['name' => $user->name]]);
    }

    public function logout(Request $request): JsonResponse
    {
        Auth::guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->json(null, 204);
    }

    public function me(Request $request): JsonResponse
    {
        // Не `auth`-middleware, а собственный 401: ответ из исключения не
        // выставляет XSRF-TOKEN cookie (см. routes/api.php).
        $user = $request->user();

        if (! $user instanceof User) {
            return response()->json(['message' => 'Unauthenticated.'], 401);
        }

        return response()->json(['user' => ['name' => $user->name]]);
    }

    private function nameTaken(string $name): bool
    {
        return User::nameTakenCi($name);
    }

    private function fieldError(string $field, string $code): JsonResponse
    {
        return response()->json([
            'message' => $code,
            'errors' => [$field => [$code]],
        ], 422);
    }
}
