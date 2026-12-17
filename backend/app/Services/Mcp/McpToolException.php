<?php

namespace App\Services\Mcp;

/**
 * Доменная ошибка инструмента MCP: у неё есть код (как у ошибок REST API —
 * board_invalid, name_taken, …) и человекочитаемое пояснение. Транспорт
 * превращает её в tools/call результат с isError: true и JSON
 * {message: <код>, error: <текст>} — агенту достаётся и код, и текст.
 */
class McpToolException extends \RuntimeException
{
    public function __construct(public readonly string $errorCode, string $message = '')
    {
        parent::__construct($message !== '' ? $message : $errorCode);
    }

    /** @return array<string, string> */
    public function toPayload(): array
    {
        return ['message' => $this->errorCode, 'error' => $this->getMessage()];
    }
}
