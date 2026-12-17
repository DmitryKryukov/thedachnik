<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Персональный токен MCP. Тело токена (`mcp_<hex>`) существует только в
 * момент выдачи; в БД лежит sha256-хеш (`token_hash`).
 */
class McpToken extends Model
{
    protected $fillable = ['user_id', 'name', 'token_hash', 'read_only', 'board_ids', 'allow_destructive', 'expires_at', 'last_used_at'];

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'read_only' => 'boolean',
            'last_used_at' => 'datetime',
            'board_ids' => 'array', 'expires_at' => 'datetime', 'allow_destructive' => 'boolean',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return array<string, mixed> */
    public function toPublicArray(): array
    {
        return [
            'id' => (string) $this->id,
            'name' => $this->name,
            'readOnly' => $this->read_only,
            'boardIds' => $this->board_ids, 'expiresAt' => $this->expires_at?->toISOString(), 'allowDestructive' => $this->allow_destructive,
            'createdAt' => $this->created_at?->toISOString(),
            'lastUsedAt' => $this->last_used_at?->toISOString(),
        ];
    }
}
