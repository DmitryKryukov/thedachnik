<?php

namespace App\Services\Mcp;

use App\Services\Board\BoardValidationException;
use App\Services\Mcp\Tools\BoardTools;
use App\Services\Mcp\Tools\ColumnTools;
use App\Services\Mcp\Tools\InsightTools;
use App\Services\Mcp\Tools\SelectionTools;
use App\Services\Mcp\Tools\TaskTools;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\RateLimiter;

/**
 * Реестр инструментов MCP поверх групп: единая точка dispatch с проверкой
 * прав токена (пишущие инструменты недоступны read-only токену).
 */
class McpToolset
{
    /** @var array<string, McpTool> */
    private array $tools = [];

    public function __construct(
        private readonly BoardWriter $writer,
        private readonly McpContext $context,
    ) {
        $groups = [
            new BoardTools($writer, $context),
            new TaskTools($writer, $context),
            new ColumnTools($writer, $context),
            new SelectionTools($writer, $context),
            new InsightTools($writer, $context),
        ];
        foreach ($groups as $group) {
            foreach ($group->tools() as $tool) {
                $this->tools[$tool->name] = $tool;
            }
        }
    }

    /** @return array<int, array<string, mixed>> */
    public function definitions(): array
    {
        return array_map(fn (McpTool $tool) => $tool->toProtocol(), array_values($this->tools));
    }

    /**
     * @param  array<string, mixed>  $arguments
     * @return array<string, mixed> payload ответа
     */
    public function call(string $name, array $arguments): array
    {
        $tool = $this->tools[$name] ?? null;
        if ($tool === null) {
            throw new McpToolException('unknown_tool', "Unknown tool $name");
        }
        $token = $this->context->token();
        $outcome = 'internal_error';
        try {
            if ($tool->writable) {
                $this->context->assertWritable();
            }
            $bulk = in_array($name, ['board_delete', 'board_archive_all', 'board_delete_archive'], true);
            if ($token) {
                $cost = match (true) {
                    $bulk, $name === 'board_export', str_starts_with($name, 'column_') => 10,
                    $tool->writable => 4,
                    default => 1,
                };
                if ($this->charge("mcp-token:{$token->id}", $cost) > 240 ||
                    $this->charge("mcp-owner:{$token->user_id}", $cost) > 480) {
                    throw new McpToolException('rate_limited', 'Retry later');
                }
                if ($bulk && ! $token->allow_destructive) {
                    throw new McpToolException('permission_denied', 'Bulk permission required');
                }
                if ($token->board_ids !== null && in_array($name, ['board_create', 'board_delete'], true)) {
                    throw new McpToolException('permission_denied', 'Board registry access required');
                }
            }
            ToolArguments::validate($tool, $arguments);
            if ($tool->requiresRevision() && ! ($arguments['dry_run'] ?? false) && ! isset($arguments['expected_revision'])) {
                throw new McpToolException('preview_required', 'Preview first, then pass expected_revision');
            }
            $result = $this->writer->execute($tool, $arguments, $this->context);
            $outcome = ($arguments['dry_run'] ?? false) ? 'preview' : 'success';

            return $result;
        } catch (BoardValidationException $e) {
            $outcome = 'board_invalid';
            throw new McpToolException($outcome, $e->getMessage());
        } catch (McpToolException $e) {
            $outcome = $e->errorCode;
            throw $e;
        } finally {
            if ($token) {
                Log::info('mcp.tool', ['token_id' => $token->id, 'tool' => $name, 'outcome' => $outcome, 'revision' => $result['revision'] ?? null]);
            }
        }
    }

    private function charge(string $key, int $cost): int
    {
        // При одновременном доступе к database cache SQLite может вернуть
        // SQLITE_BUSY при переходе от чтения счётчика к его обновлению.
        return retry([10, 20, 40, 80, 160, 320, 640],
            fn () => RateLimiter::increment($key, 60, $cost),
            when: fn (\Throwable $error) => $error instanceof QueryException && ($error->errorInfo[1] ?? null) === 5
        );
    }
}
