<?php

namespace App\Console\Commands;

use App\Models\McpToken as McpTokenModel;
use App\Models\User;
use App\Services\Mcp\McpTokenService;
use App\Services\Mcp\McpToolException;
use Illuminate\Console\Command;

/**
 * Выдача и отзыв персональных токенов MCP без интерфейса (сервер/скрипты):
 *
 *   php artisan mcp:token "Ася"
 *   php artisan mcp:token "Ася" --read-only --name="Codex"
 *   php artisan mcp:token "Ася" --revoke=3
 *
 * Секрет печатается один раз — как в настройках приложения.
 */
class McpToken extends Command
{
    protected $signature = 'mcp:token
        {user : User name (as in the app)}
        {--read-only : Issue a read-only token (default)}
        {--write : Allow board edits}
        {--allow-destructive : Allow board deletion, bulk archive and purge}
        {--days=30 : Token lifetime in days, from 1 to 365}
        {--board=* : Restrict to board id(s)}
        {--name=cli : Token name (as in the app settings)}
        {--revoke= : Revoke a token by its id}';

    protected $description = 'Issue or revoke a personal MCP token';

    public function handle(McpTokenService $tokens): int
    {
        $user = User::findByNameCi((string) $this->argument('user'));
        if ($user === null) {
            $this->error('User not found.');

            return self::FAILURE;
        }

        if ($this->option('revoke') !== null) {
            $token = McpTokenModel::where('user_id', $user->id)->where('id', (string) $this->option('revoke'))->first();
            if ($token === null) {
                $this->error('Token not found.');

                return self::FAILURE;
            }
            $token->delete();
            $this->info("Token #{$token->id} ({$token->name}) revoked.");

            return self::SUCCESS;
        }

        $name = trim((string) $this->option('name')) !== '' ? trim((string) $this->option('name')) : 'cli';
        if (($this->option('read-only') && $this->option('write')) || ! ctype_digit((string) $this->option('days'))) {
            $this->error('Invalid token options');

            return self::FAILURE;
        }
        try {
            [$token, $secret] = $tokens->issue($user, $name, ! $this->option('write'), $this->option('board') ?: null,
                (bool) $this->option('allow-destructive'), (int) $this->option('days'));
        } catch (McpToolException $e) {
            $this->error($e->getMessage());

            return self::FAILURE;
        }
        $this->info("Token #{$token->id} ({$token->name}, {$user->name})".($token->read_only ? ' [read-only]' : ''));
        $this->line($secret);
        $this->warn('Copy it now — the secret is never shown again.');

        return self::SUCCESS;
    }
}
