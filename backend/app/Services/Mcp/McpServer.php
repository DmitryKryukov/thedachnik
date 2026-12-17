<?php

namespace App\Services\Mcp;

use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Log;

/**
 * JSON-RPC ядро MCP (без транспорта): initialize, ping, tools/list,
 * tools/call. Поддерживаемые версии протокола — стабильные ревизии, ответ
 * договаривается на версию клиента. Ошибки инструментов — не JSON-RPC
 * ошибки, а tools/call результат с isError (агент получает код и текст).
 */
class McpServer
{
    public const MAX_BYTES = 1048576;

    public const VERSIONS = ['2024-11-05', '2025-03-26', '2025-06-18'];

    private const TOOL_NOT_FOUND = -32602;

    public function __construct(private readonly McpToolset $toolset) {}

    /** Одно сообщение на POST или строку stdio. */
    public function handleRaw(string $json): ?string
    {
        try {
            $raw = json_decode($json, false, 32, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            return json_encode($this->error(null, -32700, 'Parse error'));
        }
        if (! is_object($raw)) {
            return json_encode($this->error(null, -32600, 'Invalid Request'));
        }
        // Преобразуем только объекты оболочки. Вложенные объекты сохраняем
        // как stdClass, иначе {} и [] станут неразличимы для проверки аргументов.
        $payload = (array) $raw;
        if (property_exists($raw, 'params')) {
            $payload['params'] = is_object($raw->params) ? (array) $raw->params : false;
            if (is_object($raw->params) && property_exists($raw->params, 'arguments')) {
                $args = $raw->params->arguments;
                $payload['params']['arguments'] = is_object($args) ? (array) $args : false;
            }
        }
        $response = $this->dispatch($payload);

        return $response === null ? null : json_encode($response, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    }

    /**
     * @param  array<string, mixed>  $message
     * @return array<string, mixed>|null
     */
    public function dispatch(array $message): ?array
    {
        $id = array_key_exists('id', $message) ? $message['id'] : null;
        $isNotification = ! array_key_exists('id', $message);
        $method = $message['method'] ?? null;
        if (($message['jsonrpc'] ?? null) !== '2.0' || ! is_string($method) || $method === '' ||
            (! $isNotification && ! is_string($id) && ! is_int($id))) {
            return $this->error(null, -32600, 'Invalid Request');
        }
        if ($isNotification) {
            return str_starts_with($method, 'notifications/') ? null : $this->error(null, -32600, 'Request id required');
        }
        if (array_key_exists('params', $message) && ! is_array($message['params'])) {
            return $this->error($id, -32602, 'Invalid params');
        }

        $params = is_array($message['params'] ?? null) ? $message['params'] : [];

        try {
            $result = match ($method) {
                'initialize' => $this->initialize($params),
                'ping' => (object) [],
                'tools/list' => ['tools' => $this->toolset->definitions()],
                'tools/call' => $this->callTool($params),
                default => throw new MethodNotFound($method),
            };
        } catch (MethodNotFound $exception) {
            return $this->error($id, -32601, "Method not found: {$exception->method}", $exception);
        } catch (McpToolException $exception) {
            return $this->error($id, self::TOOL_NOT_FOUND, $exception->getMessage(), $exception);
        } catch (\Throwable $exception) {
            Log::error('MCP dispatch failed', [
                'exception' => $exception::class,
                'driver_code' => $exception instanceof QueryException ? ($exception->errorInfo[1] ?? null) : null,
            ]);

            return $this->error($id, -32603, 'Internal error');
        }

        return ['jsonrpc' => '2.0', 'id' => $id, 'result' => $result];
    }

    /**
     * @param  array<string, mixed>  $params
     * @return array<string, mixed>
     */
    private function initialize(array $params): array
    {
        $requested = is_string($params['protocolVersion'] ?? null) ? $params['protocolVersion'] : null;
        $negotiated = $requested !== null && in_array($requested, self::VERSIONS, true)
            ? $requested
            : self::VERSIONS[array_key_last(self::VERSIONS)];

        return [
            'protocolVersion' => $negotiated,
            'capabilities' => ['tools' => ['listChanged' => false]],
            'serverInfo' => [
                'name' => 'thedachnik',
                'title' => 'TheDachnik task manager',
                'version' => '1.0.0',
            ],
            'instructions' => 'Task manager MCP: boards, tasks, columns (cuts track/tag/type/assignee), selections, analysis. '
                .'Writes go through the live-sync operation journal and appear in open tabs immediately. '
                .'MCP edits are not undoable from the UI.',
        ];
    }

    /**
     * @param  array<string, mixed>  $params
     * @return array<string, mixed>
     */
    private function callTool(array $params): array
    {
        $name = is_string($params['name'] ?? null) ? $params['name'] : '';
        $arguments = is_array($params['arguments'] ?? null) ? $params['arguments'] : [];
        if (array_key_exists('arguments', $params) && ! is_array($params['arguments'])) {
            throw new McpToolException('invalid_argument', 'arguments must be an object');
        }
        if ($name === '') {
            throw new McpToolException('invalid_argument', 'tools/call requires params.name');
        }

        try {
            $payload = $this->toolset->call($name, $arguments);
            $text = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
        } catch (McpToolException $exception) {
            if ($exception->errorCode === 'unknown_tool') {
                throw $exception;
            }

            return [
                'content' => [[
                    'type' => 'text',
                    'text' => json_encode($exception->toPayload(), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT),
                ]],
                'isError' => true,
            ];
        }

        return [
            'content' => [['type' => 'text', 'text' => $text]],
            'structuredContent' => $payload,
            'isError' => false,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function error(int|string|null $id, int $code, string $message, ?\Throwable $data = null): array
    {
        return [
            'jsonrpc' => '2.0',
            'id' => $id,
            'error' => [
                'code' => $code,
                'message' => $message,
                'data' => ($data instanceof McpToolException) ? $data->toPayload() : null,
            ],
        ];
    }
}
