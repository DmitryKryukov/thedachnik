<?php

namespace App\Http\Middleware;

use App\Services\Mcp\McpContext;
use App\Services\Mcp\McpServer;
use App\Services\Mcp\McpTokenService;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Bearer-аутентификация MCP-транспорта (`/mcp`): `Authorization: Bearer
 * mcp_…` вместо cookie-сессии и CSRF (маршрут вне групп web/spa). Токен
 * привязывает запрос к пользователю и к флагу «только чтение».
 */
class McpAuth
{
    public function __construct(
        private readonly McpTokenService $tokens,
        private readonly McpContext $context,
    ) {}

    public function handle(Request $request, Closure $next): Response
    {
        $this->context->reset();
        if ($request->headers->has('Origin')) {
            $url = parse_url(config('app.url'));
            $trusted = ($url['scheme'] ?? '').'://'.($url['host'] ?? '').(isset($url['port']) ? ':'.$url['port'] : '');
            if ($request->headers->all('Origin') !== [$trusted]) {
                return response()->json(['message' => 'origin_forbidden'], 403);
            }
        }
        $version = $request->headers->get('MCP-Protocol-Version');
        if ($version !== null && ! in_array($version, McpServer::VERSIONS, true)) {
            return response()->json(['message' => 'unsupported_version'], 400);
        }
        if ($request->isMethod('POST') && ! $request->isJson()) {
            return response()->json(['message' => 'json_required'], 415);
        }
        if ((int) $request->header('Content-Length') > McpServer::MAX_BYTES || strlen($request->getContent()) > McpServer::MAX_BYTES) {
            return response()->json(['message' => 'message_too_large'], 413);
        }
        $header = (string) $request->headers->get('Authorization', '');
        $secret = str_starts_with($header, 'Bearer ') ? substr($header, 7) : '';
        $token = $secret !== '' ? $this->tokens->verify($secret) : null;
        if ($token === null) {
            return response()->json(['message' => 'mcp_unauthorized'], 401);
        }

        $this->tokens->touch($token);
        $this->context->authenticate($token->user, (bool) $token->read_only, $token);

        try {
            return $next($request);
        } finally {
            $this->context->reset();
        }
    }
}
