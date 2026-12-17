<?php

namespace App\Services\Mcp;

/**
 * Описание инструмента MCP: имя, схема аргументов (JSON Schema) и исполнитель.
 * Исполнитель получает аргументы и возвращает payload ответа (объект); транспорт
 * сам заворачивает его в content/structuredContent или isError.
 */
class McpTool
{
    /**
     * @param  \Closure(array<string, mixed>): array<string, mixed>  $handler
     * @param  array<string, mixed>  $schema
     */
    public function __construct(
        public readonly string $name,
        public readonly string $description,
        public readonly array $schema,
        public readonly \Closure $handler,
        public readonly bool $writable = false,
        public readonly bool $destructive = false,
    ) {}

    /** Массовые правки требуют свежей ревизии даже при повторе из старого чата. */
    public function requiresRevision(): bool
    {
        return in_array($this->name, [
            'board_delete', 'board_archive_all', 'board_delete_archive', 'column_strip',
            'column_archive', 'column_move_tasks', 'column_archive_tasks', 'column_sort',
        ], true);
    }

    /** @return array<string, mixed> */
    public function toProtocol(): array
    {
        $schema = ToolArguments::schema($this);
        $schema['properties'] = (object) $schema['properties'];

        return [
            'name' => $this->name,
            'description' => $this->description.($this->requiresRevision() ? ' Preview with dry_run=true, then pass baseRevision as expected_revision to commit.' : ''),
            'inputSchema' => $schema,
            'annotations' => [
                'readOnlyHint' => ! $this->writable,
                'destructiveHint' => $this->destructive || ($this->writable && ! in_array($this->name, [
                    'board_create', 'column_create', 'task_create', 'task_duplicate', 'selection_create', 'selection_add_task', 'task_append_description',
                ], true)),
            ],
        ];
    }
}
