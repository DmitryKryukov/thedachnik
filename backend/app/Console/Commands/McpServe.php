<?php

namespace App\Console\Commands;

use App\Services\Mcp\McpContext;
use App\Services\Mcp\McpServer;
use App\Services\Mcp\McpTokenService;
use Illuminate\Console\Command;

/**
 * stdio-транспорт MCP для локальных агентов (OpenCode, Codex):
 *
 *   php artisan mcp:serve --transport=stdio --token=mcp_… (или env MCP_TOKEN)
 *
 * STDOUT принадлежит JSON-RPC полностью: диагностика идёт в STDERR.
 * Документация протокола — docs/MCP.md.
 */
class McpServe extends Command
{
    protected $signature = 'mcp:serve
        {--transport=stdio : Transport; only stdio is supported}
        {--token= : MCP token (defaults to env MCP_TOKEN)}';

    protected $description = 'Serve the MCP tools over stdio (JSON-RPC, newline-delimited)';

    public function handle(McpServer $server, McpTokenService $tokens, McpContext $context): int
    {
        if ($this->option('transport') !== 'stdio') {
            fwrite(STDERR, "Only --transport=stdio is supported.\n");

            return self::FAILURE;
        }
        $secret = (string) ($this->option('token') ?: (string) getenv('MCP_TOKEN'));
        $token = $secret !== '' ? $tokens->verify($secret) : null;
        if ($token === null) {
            fwrite(STDERR, "Set a valid MCP_TOKEN.\n");

            return self::FAILURE;
        }
        while (($line = fgets(STDIN, McpServer::MAX_BYTES + 2)) !== false) {
            $context->reset();
            if (strlen(rtrim($line, "\n")) > McpServer::MAX_BYTES) {
                fwrite(STDERR, "MCP message too large.\n");

                return self::FAILURE;
            }
            $line = trim($line);
            if ($line === '') {
                continue;
            }
            $token = $tokens->verify($secret);
            if (! $token) {
                fwrite(STDERR, "MCP token expired or revoked.\n");

                return self::FAILURE;
            }
            $tokens->touch($token);
            $context->authenticate($token->user, $token->read_only, $token);
            try {
                $response = $server->handleRaw($line);
            } finally {
                $context->reset();
            }
            if ($response !== null) {
                fwrite(STDOUT, $response."\n");
                fflush(STDOUT);
            }
        }

        return self::SUCCESS;
    }
}
