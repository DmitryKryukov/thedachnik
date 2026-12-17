<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Services\Board\BoardOpsService;
use App\Services\Board\BoardValidationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

class BoardController extends Controller
{
    public function show(Request $request, BoardOpsService $ops): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        return response()->json($ops->snapshot($user));
    }

    public function update(Request $request, BoardOpsService $ops): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        try {
            return response()->json($ops->replace($user, (array) $request->json()->all()));
        } catch (BoardValidationException $exception) {
            return response()->json([
                'message' => 'board_invalid',
                'errors' => ['board' => [$exception->getMessage()]],
            ], 422);
        }

    }

    public function opsIndex(Request $request, BoardOpsService $ops): JsonResponse
    {
        return response()->json($ops->changes($request->user(), max(0, (int) $request->query('since', 0))));
    }

    /**
     * Пакет операций живой синхронизации: применяется по одному к текущему
     * документу (порядок — порядок ревизий), затем сохраняется существующим
     * replace-контрактом (он же назначает ключи deep links новым строкам).
     * В ответе — операции, обогащённые ключами: создатель и слушатели
     * получают адреса созданных сущностей одной порцией.
     */
    public function opsStore(Request $request, BoardOpsService $opsService): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        // Тело читается сырым: глобальный ConvertEmptyStringsToNull превращает
        // пустую строку поля в null, а контракт doc.patch различает их
        // (null — «поле убрано», '' — легальное значение). Через input-bag
        // пустые описания задач стирались бы применением операции.
        $payload = json_decode($request->getContent(), true);
        if (! is_array($payload)) {
            return response()->json(['message' => 'board_invalid'], 422);
        }

        try {
            $validated = Validator::make($payload, [
                'since' => ['sometimes', 'integer', 'min:0'],
                'ops' => ['required', 'array', 'list', 'max:500'],
                'ops.*.id' => ['required', 'string', 'max:64', 'distinct:strict'],
                'ops.*.patch' => ['required', 'array'],
            ])->validate();
        } catch (ValidationException $exception) {
            return response()->json([
                'message' => $exception->getMessage(),
                'errors' => $exception->errors(),
            ], 422);
        }

        try {
            $result = $opsService->append($user, array_map(
                fn (array $op) => ['id' => (string) $op['id'], 'patch' => (array) $op['patch']],
                $validated['ops'],
            ), isset($validated['since']) ? (int) $validated['since'] : null);
        } catch (BoardValidationException $exception) {
            return response()->json([
                'message' => 'board_invalid',
                'errors' => ['board' => [$exception->getMessage()]],
            ], 422);
        }

        return response()->json($result);
    }
}
