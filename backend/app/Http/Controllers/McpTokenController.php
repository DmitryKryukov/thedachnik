<?php

namespace App\Http\Controllers;

use App\Models\McpToken;
use App\Models\User;
use App\Services\Mcp\McpTokenService;
use App\Services\Mcp\McpToolException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/**
 * Управление персональными токенами MCP из настроек SPA (cookie-сессия и
 * CSRF — как у остальных /api). Секрет возвращается один раз, при создании.
 */
class McpTokenController extends Controller
{
    public function __construct(private readonly McpTokenService $tokens) {}

    public function index(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $rows = McpToken::where('user_id', $user->id)->orderBy('id')->get();

        return response()->json(['tokens' => $rows->map(fn (McpToken $token) => $token->toPublicArray())->values()->all()]);
    }

    public function store(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $name = $request->input('name');
        if ($name !== null && ! is_string($name)) {
            return $this->invalid('invalid_argument', 'name');
        }
        $name = trim($name ?? '');
        if ($name === '') {
            $name = 'Новый токен';
        }
        if (mb_strlen($name) > 64) {
            return $this->invalid('name_too_long', 'name');
        }

        $data = $request->validate([
            'readOnly' => ['sometimes', 'boolean:strict'],
            'allowDestructive' => ['sometimes', 'boolean:strict'],
            'expiresInDays' => ['sometimes', 'integer:strict', 'between:1,365'],
            'boardIds' => ['sometimes', 'array', 'list', 'min:1', 'max:100'],
            'boardIds.*' => ['string', 'required', 'max:64', 'distinct:strict'],
        ]);
        try {
            [$token,$secret] = $this->tokens->issue($user, $name, $data['readOnly'] ?? true,
                $data['boardIds'] ?? null, $data['allowDestructive'] ?? false, $data['expiresInDays'] ?? 30);
        } catch (McpToolException $e) {
            return $this->invalid($e->errorCode, 'boardIds');
        }

        return response()->json(['token' => $token->toPublicArray(), 'secret' => $secret], 201, ['Cache-Control' => 'no-store']);
    }

    public function destroy(Request $request, string $id): Response|JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $token = McpToken::where('user_id', $user->id)->where('id', $id)->first();
        if ($token === null) {
            return response()->json(['message' => 'not_found'], 404);
        }
        $token->delete();

        return response()->noContent();
    }

    private function invalid(string $code, string $field): JsonResponse
    {
        return response()->json(['message' => $code, 'errors' => [$field => [$code]]], 422);
    }
}
