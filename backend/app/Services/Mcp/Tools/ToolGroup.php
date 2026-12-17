<?php

namespace App\Services\Mcp\Tools;

use App\Services\Mcp\BoardWriter;
use App\Services\Mcp\McpContext;
use App\Services\Mcp\McpTool;
use App\Services\Mcp\McpToolException;

/**
 * База групп инструментов MCP: доступ к документу, аргументы и общий
 * коммит операции (с проверкой прав токена).
 */
abstract class ToolGroup
{
    public function __construct(
        protected readonly BoardWriter $writer,
        protected readonly McpContext $context,
    ) {}

    /** @return array<int, McpTool> */
    abstract public function tools(): array;

    /** @return array<string, mixed> документ реестра пользователя */
    protected function document(): array
    {
        return $this->writer->document();
    }

    /**
     * @param  array<string, mixed>  $args
     * @return array{changed: bool, revision: int|null, dryRun: bool, document: array<string, mixed>}
     */
    protected function commit(array $patch, array $args): array
    {
        $this->context->assertWritable();

        return $this->writer->commit($patch, $args);
    }

    protected static function dryRun(array $args): bool
    {
        return (bool) ($args['dry_run'] ?? false);
    }

    protected static function ref(array $args, string $key): string
    {
        $value = trim((string) ($args[$key] ?? ''));
        if ($value === '') {
            throw new McpToolException('invalid_argument', "$key is required");
        }

        return $value;
    }

    protected static function optString(array $args, string $key): ?string
    {
        if (! array_key_exists($key, $args) || $args[$key] === null) {
            return null;
        }
        if (! is_string($args[$key])) {
            throw new McpToolException('invalid_argument', "$key must be a string");
        }

        return $args[$key];
    }

    /** @param array<string, mixed> $args */
    protected static function bool(array $args, string $key): ?bool
    {
        if (! array_key_exists($key, $args) || $args[$key] === null) {
            return null;
        }
        if (! is_bool($args[$key])) {
            throw new McpToolException('invalid_argument', "$key must be a boolean");
        }

        return $args[$key];
    }

    /**
     * @param  array<string, mixed>  $args
     * @return array<int, string>|null
     */
    protected static function stringList(array $args, string $key): ?array
    {
        if (! array_key_exists($key, $args) || $args[$key] === null) {
            return null;
        }
        if (! is_array($args[$key])) {
            throw new McpToolException('invalid_argument', "$key must be an array of strings");
        }
        $values = [];
        foreach ($args[$key] as $entry) {
            if (! is_string($entry)) {
                throw new McpToolException('invalid_argument', "$key must be an array of strings");
            }
            $values[] = $entry;
        }

        return $values;
    }
}
