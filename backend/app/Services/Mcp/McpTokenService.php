<?php

namespace App\Services\Mcp;

use App\Models\Board;
use App\Models\McpToken;
use App\Models\User;

/**
 * Выдача и проверка персональных токенов MCP. Секрет (`mcp_<hex>`) хранится
 * только хешем: sha256 детерминирован, реверс невозможен, длина секрета
 * (32 байта случайных) делает перебор бессмысленным.
 */
class McpTokenService
{
    /**
     * Создать токен и вернуть [модель, секрет показать один раз].
     *
     * @return array{0: McpToken, 1: string}
     */
    public function issue(User $user, string $name, bool $readOnly = true, ?array $boardIds = null, bool $allowDestructive = false, int $days = 30): array
    {
        if ($days < 1 || $days > 365 || ($readOnly && $allowDestructive) || mb_strlen($name) > 64) {
            throw new McpToolException('invalid_argument', 'Invalid lifetime, name or permissions');
        }
        if ($boardIds !== null) {
            $own = Board::where('user_id', $user->id)->pluck('id')->all();
            if (! $boardIds || count($boardIds) !== count(array_unique($boardIds)) || array_diff($boardIds, $own)) {
                throw new McpToolException('invalid_scope', 'Invalid board selection');
            }
        }
        $secret = 'mcp_'.bin2hex(random_bytes(32));
        $token = McpToken::create([
            'user_id' => $user->id,
            'name' => $name,
            'token_hash' => $this->hash($secret),
            'read_only' => $readOnly,
            'board_ids' => $boardIds,
            'expires_at' => now()->addDays($days),
            'allow_destructive' => $allowDestructive,
        ]);

        return [$token, $secret];
    }

    /** Проверить секрет и вернуть токен с владельцем; невалидный — null. */
    public function verify(string $secret): ?McpToken
    {
        $token = McpToken::with('user')->where('token_hash', $this->hash($secret))->first();
        if ($token === null || $token->user === null || $token->expires_at?->lte(now())) {
            return null;
        }

        return $token;
    }

    public function touch(McpToken $token): void
    {
        if ($token->last_used_at?->gt(now()->subMinute())) {
            return;
        }
        $token->forceFill(['last_used_at' => now()])->save();
    }

    private function hash(string $secret): string
    {
        return hash('sha256', $secret);
    }
}
