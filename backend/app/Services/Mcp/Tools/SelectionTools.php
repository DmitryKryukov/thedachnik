<?php

namespace App\Services\Mcp\Tools;

use App\Services\Mcp\BoardQuery;
use App\Services\Mcp\McpTool;
use App\Services\Mcp\McpToolException;
use App\Services\Mcp\SyncPatch;
use Illuminate\Support\Str;

/**
 * Инструменты выборок (скоуп-спринтов): создание/правка/удаление и работа с
 * упорядоченным членством задач. Идентичность — id задач в taskIds
 * (порт selectionCommands: addToScope/moveInScope/reorderScope/removeFromScope).
 */
class SelectionTools extends ToolGroup
{
    public function tools(): array
    {
        return [
            new McpTool('selection_create', 'Create a selection (named manual scope-sprint) on a board.', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string'],
                    'name' => ['type' => 'string'],
                    'color' => ['type' => 'string'],
                    'icon' => ['type' => 'string', 'description' => 'Default "sprint".'],
                    'id' => ['type' => 'string'],
                ],
                'required' => ['board', 'name'],
            ], $this->create(...), writable: true),
            new McpTool('selection_update', 'Update selection meta: name, color, icon (pass null to clear).', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string'],
                    'selection' => ['type' => 'string', 'description' => 'Selection id or name.'],
                    'name' => ['type' => 'string'],
                    'color' => ['type' => ['string', 'null'], 'description' => 'Pass null to clear.'],
                    'icon' => ['type' => ['string', 'null'], 'description' => 'Pass null to clear.'],
                ],
                'required' => ['board', 'selection'],
            ], $this->update(...), writable: true),
            new McpTool('selection_delete', 'Delete a selection (tasks stay on the board).', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string'],
                    'selection' => ['type' => 'string'],
                    'dry_run' => ['type' => 'boolean'],
                ],
                'required' => ['board', 'selection'],
            ], $this->delete(...), writable: true, destructive: true),
            new McpTool('selection_add_task', 'Add a task to the selection scope at a position (start/end/after).', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string'],
                    'selection' => ['type' => 'string'],
                    'task' => ['type' => 'string'],
                    'position' => ['type' => 'string', 'enum' => ['start', 'end', 'after'], 'description' => 'Default "end".'],
                    'after_task' => ['type' => 'string'],
                    'dry_run' => ['type' => 'boolean'],
                ],
                'required' => ['board', 'selection', 'task'],
            ], $this->addTask(...), writable: true),
            new McpTool('selection_remove_task', 'Remove a task from the selection scope (the task itself stays).', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string'],
                    'selection' => ['type' => 'string'],
                    'task' => ['type' => 'string'],
                    'dry_run' => ['type' => 'boolean'],
                ],
                'required' => ['board', 'selection', 'task'],
            ], $this->removeTask(...), writable: true),
            new McpTool('selection_reorder_tasks', 'Set the exact scope order by a full list of task ids.', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string'],
                    'selection' => ['type' => 'string'],
                    'task_ids' => ['type' => 'array', 'items' => ['type' => 'string'], 'description' => 'Full new order of the scope membership.'],
                    'dry_run' => ['type' => 'boolean'],
                ],
                'required' => ['board', 'selection', 'task_ids'],
            ], $this->reorder(...), writable: true),
        ];
    }

    /** @param array<string, mixed> $args */
    private function create(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];
        $scope = (string) $board['id'];
        $entity = array_filter([
            'id' => self::optString($args, 'id') ?? (string) Str::uuid(),
            'name' => trim(self::ref($args, 'name')),
            'color' => self::optString($args, 'color'),
            'icon' => self::optString($args, 'icon') ?? 'sprint',
            'taskIds' => [],
        ], fn ($value) => $value !== null);

        $patch = (new SyncPatch)->upsert($scope, 'selection', (string) $entity['id'], $entity);
        $order = array_map(fn (array $item) => (string) $item['id'], $board['selections'] ?? []);
        $order[] = (string) $entity['id'];
        $patch->order($scope, 'selections', $order);
        $result = $this->commit($patch->toArray(), $args);

        return ['changed' => $result['changed'], 'dryRun' => $result['dryRun'], 'revision' => $result['revision'], 'selection' => $entity];
    }

    /** @param array<string, mixed> $args */
    private function update(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];
        $scope = (string) $board['id'];
        $selection = BoardQuery::selection($board, self::ref($args, 'selection'));
        $fields = [];
        if (self::optString($args, 'name') !== null) {
            $fields['name'] = trim((string) $args['name']);
        }
        foreach (['color', 'icon'] as $field) {
            if (array_key_exists($field, $args)) {
                $fields[$field] = self::optString($args, $field);
            }
        }
        $patch = (new SyncPatch)->upsert($scope, 'selection', (string) $selection['id'], $fields);
        $result = $this->commit($patch->toArray(), $args);

        return ['changed' => $result['changed'], 'dryRun' => $result['dryRun'], 'revision' => $result['revision'], 'selection' => array_merge($selection, $fields)];
    }

    /** @param array<string, mixed> $args */
    private function delete(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];
        $scope = (string) $board['id'];
        $selection = BoardQuery::selection($board, self::ref($args, 'selection'));
        $patch = (new SyncPatch)->delete($scope, 'selection', (string) $selection['id']);
        $patch->order($scope, 'selections', array_map(
            fn (array $item) => (string) $item['id'],
            array_filter($board['selections'] ?? [], fn (array $item) => (string) $item['id'] !== (string) $selection['id']),
        ));
        $result = $this->commit($patch->toArray(), $args);

        return ['changed' => $result['changed'], 'dryRun' => $result['dryRun'], 'revision' => $result['revision'], 'deletedSelection' => (string) ($selection['name'] ?? '')];
    }

    /** @param array<string, mixed> $args */
    private function addTask(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];
        $scope = (string) $board['id'];
        $selection = BoardQuery::selection($board, self::ref($args, 'selection'));
        $task = BoardQuery::task($board, self::ref($args, 'task'));
        $ids = array_map('strval', $selection['taskIds'] ?? []);
        $taskId = (string) $task['id'];
        if (in_array($taskId, $ids, true)) {
            return ['changed' => false, 'dryRun' => self::dryRun($args), 'revision' => null, 'taskIds' => $ids];
        }
        $position = self::optString($args, 'position') ?? 'end';
        $rest = array_values(array_filter($ids, fn (string $id) => $id !== $taskId));
        $anchorIndex = null;
        $after = self::optString($args, 'after_task');
        if ($after !== null) {
            $anchorTask = BoardQuery::task($board, $after);
            $anchorIndex = array_search((string) $anchorTask['id'], $rest, true);
            if ($anchorIndex === false) {
                throw new McpToolException('invalid_argument', 'Anchor is outside this selection');
            }
        }
        $index = match ($position) {
            'start' => 0,
            'end' => count($rest),
            'after' => $anchorIndex !== null ? $anchorIndex + 1 : count($rest),
            default => throw new McpToolException('invalid_argument', 'position must be one of: start, end, after'),
        };
        array_splice($rest, max(0, min($index, count($rest))), 0, [$taskId]);

        $patch = (new SyncPatch)->order($scope, 'selectionTaskIds', $rest, (string) $selection['id']);
        $result = $this->commit($patch->toArray(), $args);

        return ['changed' => $result['changed'], 'dryRun' => $result['dryRun'], 'revision' => $result['revision'], 'taskIds' => $rest];
    }

    /** @param array<string, mixed> $args */
    private function removeTask(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];
        $scope = (string) $board['id'];
        $selection = BoardQuery::selection($board, self::ref($args, 'selection'));
        $task = BoardQuery::task($board, self::ref($args, 'task'));
        $ids = array_values(array_filter(
            array_map('strval', $selection['taskIds'] ?? []),
            fn (string $id) => $id !== (string) $task['id'],
        ));
        $patch = (new SyncPatch)->order($scope, 'selectionTaskIds', $ids, (string) $selection['id']);
        $result = $this->commit($patch->toArray(), $args);

        return ['changed' => $result['changed'], 'dryRun' => $result['dryRun'], 'revision' => $result['revision'], 'taskIds' => $ids];
    }

    /** @param array<string, mixed> $args */
    private function reorder(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];
        $scope = (string) $board['id'];
        $selection = BoardQuery::selection($board, self::ref($args, 'selection'));
        $ids = [];
        foreach (self::stringList($args, 'task_ids') ?? [] as $ref) {
            $task = BoardQuery::task($board, $ref);
            if (in_array($task['id'], $ids, true)) {
                throw new McpToolException('invalid_argument', 'Duplicate selection member');
            }
            $ids[] = (string) $task['id'];
        }
        $patch = (new SyncPatch)->order($scope, 'selectionTaskIds', $ids, (string) $selection['id']);
        $result = $this->commit($patch->toArray(), $args);

        return ['changed' => $result['changed'], 'dryRun' => $result['dryRun'], 'revision' => $result['revision'], 'taskIds' => $ids];
    }
}
