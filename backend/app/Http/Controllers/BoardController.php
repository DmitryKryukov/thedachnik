<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Services\Board\BoardSerializer;
use App\Services\Board\BoardValidationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class BoardController extends Controller
{
    public function show(Request $request, BoardSerializer $serializer): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        return response()->json($serializer->document($user));
    }

    public function update(Request $request, BoardSerializer $serializer): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        try {
            $serializer->replace($user, (array) $request->json()->all());
        } catch (BoardValidationException $exception) {
            return response()->json([
                'message' => 'board_invalid',
                'errors' => ['board' => [$exception->getMessage()]],
            ], 422);
        }

        // PUT отвечает 200 с актуальным документом: клиент обязан принять
        // из него ключи deep links, назначенные только что созданным строкам
        // (новые задачи получают URL сразу после первого сохранения).
        return response()->json($serializer->document($user));
    }
}
