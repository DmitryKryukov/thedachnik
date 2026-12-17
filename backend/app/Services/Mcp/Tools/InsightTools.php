<?php

namespace App\Services\Mcp\Tools;

use App\Services\Mcp\BoardQuery;
use App\Services\Mcp\McpTool;
use App\Services\Mcp\McpToolException;

/**
 * Аналитика: универсальная группировка задач (task_aggregate) — вместо
 * библиотеки штучных отчётов агент получает счётчики по любому разрезу,
 * приоритету и статусу с теми же фильтрами, что у task_list.
 */
class InsightTools extends ToolGroup
{
    /** Ярлыки поиска: оба языка продукта. */
    private const LABEL_SETS = [
        [
            'cut.withoutType' => 'без типа',
            'priority.minor' => 'низкий',
            'priority.normal' => 'обычный',
            'priority.major' => 'высокий',
        ],
        [
            'cut.withoutType' => 'without type',
            'priority.minor' => 'minor',
            'priority.normal' => 'normal',
            'priority.major' => 'major',
        ],
    ];

    public function tools(): array
    {
        return [
            new McpTool('task_aggregate', 'Count tasks grouped over `group_by` (track|tag|type|assignee|priority|status) with the same filters as task_list. Multi-value cuts count a task into each of its groups; group "@none" = tasks without that value.', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string'],
                    'group_by' => ['type' => 'string', 'enum' => ['track', 'tag', 'type', 'assignee', 'priority', 'status']],
                    'status' => ['type' => 'string', 'enum' => ['Open', 'Closed']],
                    'archived' => ['type' => 'boolean', 'description' => 'false (default) = active tasks only.'],
                    'track' => ['type' => 'string'],
                    'tag' => ['type' => 'string'],
                    'type' => ['type' => 'string'],
                    'assignee' => ['type' => 'string'],
                    'selection' => ['type' => 'string'],
                    'query' => ['type' => 'string'],
                ],
                'required' => ['board', 'group_by'],
            ], $this->aggregate(...)),
        ];
    }

    /** @param array<string, mixed> $args */
    private function aggregate(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];
        $groupBy = self::ref($args, 'group_by');
        if (! in_array($groupBy, ['track', 'tag', 'type', 'assignee', 'priority', 'status'], true)) {
            throw new McpToolException('invalid_argument', 'group_by must be one of: track, tag, type, assignee, priority, status');
        }

        $sections = [];
        foreach (['track', 'tag', 'type', 'assignee'] as $cut) {
            $value = self::optString($args, $cut);
            if ($value !== null) {
                $sections[$cut] = $value === BoardQuery::NONE
                    ? null
                    : BoardQuery::columnValue(BoardQuery::column($board, $cut, $value), $cut);
            }
        }
        $selectionIds = null;
        if (self::optString($args, 'selection') !== null) {
            $selectionIds = BoardQuery::selection($board, (string) $args['selection'])['taskIds'] ?? [];
        }
        $tasks = BoardQuery::filterTasks(
            $board,
            self::optString($args, 'status'),
            self::bool($args, 'archived') ?? false,
            $sections,
            $selectionIds,
            self::optString($args, 'query'),
            self::LABEL_SETS,
        );

        $names = BoardQuery::assigneeNames($board);
        $groups = [];
        foreach ($tasks as $task) {
            $values = match ($groupBy) {
                'status' => [(string) ($task['status'] ?? 'Open')],
                'priority' => [(string) ($task['priority'] ?? 'normal')],
                'track' => [(string) ($task['trackId'] ?? '')],
                'type' => [($task['type'] ?? null) !== null ? (string) $task['type'] : BoardQuery::NONE],
                'tag' => ($task['tags'] ?? []) === [] ? [BoardQuery::NONE] : array_map('strval', $task['tags']),
                'assignee' => ($task['assignees'] ?? []) === [] ? [BoardQuery::NONE] : array_map('strval', $task['assignees']),
            };
            foreach ($values as $value) {
                $groups[$value] ??= ['value' => $value, 'tasks' => 0, 'open' => 0, 'closed' => 0];
                $groups[$value]['tasks']++;
                if (($task['status'] ?? 'Open') === 'Open') {
                    $groups[$value]['open']++;
                } else {
                    $groups[$value]['closed']++;
                }
            }
        }

        $result = [];
        foreach ($groups as $group) {
            if ($groupBy === 'assignee' && $group['value'] !== BoardQuery::NONE) {
                $group['label'] = $names[$group['value']] ?? null;
            }
            $result[] = $group;
        }

        return [
            'group_by' => $groupBy,
            'total' => count($tasks),
            'groups' => array_values($result),
        ];
    }
}
