<?php

namespace App\Http\Controllers;

use App\Services\Mcp\McpServer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/**
 * MCP-транспорт Streamable HTTP в stateless-режиме: POST с JSON-RPC телом →
 * JSON-RPC ответ (или 202 без тела, если запрос состоял из уведомлений).
 * Долгоживущих SSE-потоков нет намеренно: маршрут работает и на обычном
 * PHP-FPM/CGI (shared hosting), клиентам достаточно POST-ответов.
 */
class McpController extends Controller
{
    public function __construct(private readonly McpServer $server) {}

    public function handle(Request $request): Response|JsonResponse
    {
        // Тело читается сырым: JSON-RPC значимы и пустые строки полей
        // (та же причина, что у /api/board/ops).
        $body = $this->server->handleRaw($request->getContent());
        if ($body === null) {
            return response()->noContent(202);
        }

        return response($body, 200, ['Content-Type' => 'application/json']);
    }

    /** GET/DELETE не входят в stateless-транспорт (спека рекомендует 405). */
    public function unsupported(): JsonResponse
    {
        return response()->json(['message' => 'method_not_allowed'], 405, ['Allow' => 'POST']);
    }
}
