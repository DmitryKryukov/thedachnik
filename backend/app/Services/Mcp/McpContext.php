<?php

namespace App\Services\Mcp;

use App\Models\McpToken;
use App\Models\User;

/**
 * Идентичность вызывающего MCP: пользователь-владелец токена и флаг
 * «только чтение». Заполняется мидлварой HTTP-транспорта или
 * stdio-командой из --token/env MCP_TOKEN; инструменты читают контекст
 * отсюда и не знают о транспорте.
 */
class McpContext
{
    private ?User $user = null;

    private bool $readOnly = false;

    private ?McpToken $token = null;

    public function reset(): void
    {
        $this->user = $this->token = null;
        $this->readOnly = true;
    }

    public function token(): ?McpToken
    {
        return $this->token;
    }

    public function authenticate(User $user, bool $readOnly, ?McpToken $token = null): void
    {
        $this->user = $user;
        $this->token = $token;
        $this->readOnly = $readOnly;
    }

    public function check(): void
    {
        if ($this->user === null) {
            throw new McpToolException('mcp_unauthorized', 'MCP token required');
        }
    }

    public function user(): User
    {
        $this->check();

        /** @var User $user */
        $user = $this->user;

        return $user;
    }

    /** Пишущие инструменты обязаны спросить разрешение до записи. */
    public function assertWritable(): void
    {
        $this->check();
        if ($this->readOnly) {
            throw new McpToolException('read_only_token', 'This MCP token is read-only');
        }
    }
}
