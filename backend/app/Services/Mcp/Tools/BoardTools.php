<?php

namespace App\Services\Mcp\Tools;

use App\Services\Mcp\BoardQuery;
use App\Services\Mcp\McpTool;
use App\Services\Mcp\McpToolException;
use App\Services\Mcp\SyncPatch;
use Illuminate\Support\Str;

/**
 * Инструменты досок: список, сводка, создание/правка/удаление, экспорт
 * (JSON контракта boardCodec), архивация всего и чистка архива.
 * Архивация/чистка зеркалят boardCommands.archiveAll / deleteArchive.
 */
class BoardTools extends ToolGroup
{
    public function tools(): array
    {
        return [
            new McpTool('board_list', 'List the user boards with deep-link keys and task counters.', [
                'type' => 'object',
                'properties' => [],
            ], $this->list(...)),
            new McpTool('board_summary', 'Compact overview of one board: counters, columns of all 4 cuts (track/tag/type/assignee) with per-column task counts, and selections.', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string', 'description' => 'Board id or key (e.g. DIZ-2).'],
                ],
                'required' => ['board'],
            ], $this->summary(...)),
            new McpTool('board_create', 'Create an empty board.', [
                'type' => 'object',
                'properties' => [
                    'name' => ['type' => 'string', 'description' => 'Default "Новая доска".'],
                    'color' => ['type' => 'string'],
                    'icon' => ['type' => 'string'],
                    'id' => ['type' => 'string', 'description' => 'Optional client-generated id.'],
                ],
            ], $this->create(...), writable: true),
            new McpTool('board_update', 'Update board meta: name, color, icon. `set_active` switches the user active board (view state).', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string'],
                    'name' => ['type' => 'string'],
                    'color' => ['type' => ['string', 'null'], 'description' => 'Pass null to clear.'],
                    'icon' => ['type' => ['string', 'null'], 'description' => 'Pass null to clear.'],
                    'set_active' => ['type' => 'boolean'],
                ],
                'required' => ['board'],
            ], $this->update(...), writable: true),
            new McpTool('board_delete', 'Delete a board with ALL its tasks and columns. The last board cannot be deleted.', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string'],
                    'dry_run' => ['type' => 'boolean'],
                ],
                'required' => ['board'],
            ], $this->delete(...), writable: true, destructive: true),
            new McpTool('board_export', 'Export data as JSON (same contract as the UI file export): whole board, or a fragment with `task`, or `cut`+`value` (column fragment, value "@none" = «Без …» section).', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string'],
                    'task' => ['type' => 'string', 'description' => 'Task id or key → single task fragment.'],
                    'cut' => ['type' => 'string', 'enum' => ['track', 'tag', 'type', 'assignee'], 'description' => 'Column fragment cut.'],
                    'value' => ['type' => 'string', 'description' => 'Column id/name, or "@none" for the «Без …» section.'],
                ],
                'required' => ['board'],
            ], $this->export(...)),
            new McpTool('board_archive_all', 'Archive EVERYTHING on the board (tasks and all columns; selections stay). Rough move: the whole board goes to the archive.', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string'],
                    'dry_run' => ['type' => 'boolean'],
                ],
                'required' => ['board'],
            ], $this->archiveAll(...), writable: true, destructive: true),
            new McpTool('board_delete_archive', 'Purge the archive: delete archived tasks and columns; archived tag/type/assignee values are stripped from surviving tasks.', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string'],
                    'dry_run' => ['type' => 'boolean'],
                ],
                'required' => ['board'],
            ], $this->deleteArchive(...), writable: true, destructive: true),
        ];
    }

    /** @param array<string, mixed> $args */
    private function list(array $args): array
    {
        $document = $this->document();
        $boards = [];
        foreach ($document['boards'] ?? [] as $board) {
            $tasks = $board['tasks'] ?? [];
            $boards[] = array_filter([
                'id' => (string) ($board['id'] ?? ''),
                'key' => $board['key'] ?? null,
                'name' => (string) ($board['name'] ?? ''),
                'color' => $board['color'] ?? null,
                'icon' => $board['icon'] ?? null,
                'active' => (string) ($document['activeBoardId'] ?? '') === (string) ($board['id'] ?? ''),
                'tasks' => count(array_filter($tasks, fn (array $task) => empty($task['archived']))),
                'open' => count(array_filter($tasks, fn (array $task) => empty($task['archived']) && ($task['status'] ?? 'Open') === 'Open')),
                'archived' => count(array_filter($tasks, fn (array $task) => ! empty($task['archived']))),
            ], fn ($value) => $value !== null);
        }

        return ['boards' => $boards];
    }

    /** @param array<string, mixed> $args */
    private function summary(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];
        $tasks = $board['tasks'] ?? [];

        $columns = [];
        foreach (['track', 'tag', 'type', 'assignee'] as $cut) {
            $columns[$cut] = array_map(
                fn (array $column) => BoardQuery::describeColumn($board, $cut, $column),
                BoardQuery::columns($board, $cut),
            );
            $none = array_filter($tasks, fn (array $task) => empty($task['archived']) && BoardQuery::inSection($task, $cut, null));
            $columns[$cut][] = ['name' => '@none (Без …)', 'tasks' => count($none), 'open' => count(array_filter($none, fn (array $task) => $task['status'] === 'Open'))];
        }

        return [
            'board' => array_filter([
                'id' => (string) ($board['id'] ?? ''),
                'key' => $board['key'] ?? null,
                'name' => (string) ($board['name'] ?? ''),
                'color' => $board['color'] ?? null,
                'icon' => $board['icon'] ?? null,
            ], fn ($value) => $value !== null),
            'counters' => [
                'tasks' => count(array_filter($tasks, fn (array $task) => empty($task['archived']))),
                'open' => count(array_filter($tasks, fn (array $task) => empty($task['archived']) && ($task['status'] ?? 'Open') === 'Open')),
                'closed' => count(array_filter($tasks, fn (array $task) => empty($task['archived']) && ($task['status'] ?? 'Open') === 'Closed')),
                'archived' => count(array_filter($tasks, fn (array $task) => ! empty($task['archived']))),
            ],
            'columns' => $columns,
            'selections' => array_map(fn (array $selection) => [
                'id' => (string) ($selection['id'] ?? ''),
                'name' => (string) ($selection['name'] ?? ''),
                'tasks' => count($selection['taskIds'] ?? []),
            ], $board['selections'] ?? []),
        ];
    }

    /** @param array<string, mixed> $args */
    private function create(array $args): array
    {
        $this->context->assertWritable();
        $id = self::optString($args, 'id') ?? (string) Str::uuid();
        $fields = array_filter([
            'name' => trim((string) ($args['name'] ?? '')) !== '' ? trim((string) $args['name']) : 'Новая доска',
            'color' => self::optString($args, 'color'),
            'icon' => self::optString($args, 'icon'),
            // Пустые списки на месте: новые клиенты получают те же ключи, что и
            // при чтении документа (фронт-кодек ждёт массивы).
            'tracks' => [],
            'tasks' => [],
            'tags' => [],
            'types' => [],
            'assignees' => [],
            'selections' => [],
        ], fn ($value) => $value !== null);

        $patch = (new SyncPatch)->upsert('', 'board', $id, $fields);
        $result = $this->commit($patch->toArray(), $args);

        return $this->finishBoard($result, $id);
    }

    /** @param array<string, mixed> $args */
    private function update(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];
        $id = (string) $board['id'];
        $fields = [];
        if (self::optString($args, 'name') !== null) {
            $fields['name'] = trim((string) $args['name']);
        }
        foreach (['color', 'icon'] as $field) {
            if (array_key_exists($field, $args)) {
                $fields[$field] = self::optString($args, $field);
            }
        }
        $patch = new SyncPatch;
        if ($fields !== []) {
            $patch->upsert('', 'board', $id, $fields);
        }
        $result = $this->commit($patch->toArray(), $args);

        $active = [];
        if (self::bool($args, 'set_active') ?? false) {
            $active = ['activeBoardId' => $id];
            // Активная доска — view state пользователя: хранится в профиле,
            // а не в документе, и не создаёт операцию журнала.
            $result['changed'] = $this->writer->setActive($id, $result['dryRun']) || $result['changed'];
        }

        return $this->finishBoard($result, $id) + $active;
    }

    /** @param array<string, mixed> $args */
    private function delete(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];
        if (count($document['boards'] ?? []) <= 1) {
            throw new McpToolException('last_board', 'The last board cannot be deleted');
        }
        $id = (string) $board['id'];
        $order = array_values(array_filter(
            array_map(fn (array $item) => (string) ($item['id'] ?? ''), $document['boards'] ?? []),
            fn (string $item) => $item !== $id,
        ));
        $patch = (new SyncPatch)
            ->delete('', 'board', $id)
            ->order('', 'boards', $order);
        $result = $this->commit($patch->toArray(), $args);

        return ['changed' => $result['changed'], 'dryRun' => $result['dryRun'], 'revision' => $result['revision'], 'deletedBoard' => $id];
    }

    /** @param array<string, mixed> $args */
    private function export(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];

        $taskRef = self::optString($args, 'task');
        $cut = self::optString($args, 'cut');
        $value = self::optString($args, 'value');
        if ($taskRef !== null) {
            $task = BoardQuery::task($board, $taskRef);
            if (! empty($task['archived'])) {
                throw new McpToolException('task_not_found', 'Task is archived');
            }

            return ['fragment' => 'task'] + $this->subgraph($board, [$task], []);
        }
        if ($cut !== null && $value !== null) {
            if ($value === BoardQuery::NONE) {
                $tasks = array_values(array_filter(
                    $board['tasks'] ?? [],
                    fn (array $task) => empty($task['archived']) && BoardQuery::inSection($task, $cut, null),
                ));

                return ['fragment' => 'none'] + $this->subgraph($board, $tasks, []);
            }
            $column = BoardQuery::column($board, $cut, $value);
            if (! empty($column['archived']) || ! empty($column['separator'])) {
                throw new McpToolException('column_not_found', 'Choose an active column');
            }
            $tasks = array_values(array_filter(
                $board['tasks'] ?? [],
                fn (array $task) => empty($task['archived']) && BoardQuery::inSection($task, $cut, BoardQuery::columnValue($column, $cut)),
            ));

            return ['fragment' => $cut] + $this->subgraph($board, $tasks, [$cut.'s' => [$column]]);
        }

        return [
            'version' => 5,
            'meta' => array_filter([
                'name' => (string) ($board['name'] ?? ''),
                'color' => $board['color'] ?? null,
                'icon' => $board['icon'] ?? null,
            ], fn ($value) => $value !== null),
            'tracks' => $board['tracks'] ?? [],
            'tasks' => $board['tasks'] ?? [],
            'tags' => $board['tags'] ?? [],
            'types' => $board['types'] ?? [],
            'assignees' => $board['assignees'] ?? [],
            'selections' => $board['selections'] ?? [],
        ];
    }

    /** @param array<string, mixed> $args */
    private function archiveAll(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];
        $scope = (string) $board['id'];
        $patch = new SyncPatch;
        foreach ($board['tracks'] ?? [] as $item) {
            if (empty($item['archived'])) {
                $patch->upsert($scope, 'track', (string) $item['id'], ['archived' => true]);
            }
        }
        foreach (['tag' => 'tags', 'type' => 'types', 'assignee' => 'assignees'] as $kind => $collection) {
            foreach ($board[$collection] ?? [] as $item) {
                if (empty($item['archived'])) {
                    $patch->upsert($scope, $kind, (string) ($item['id'] ?? $item['name']), ['archived' => true]);
                }
            }
        }
        foreach ($board['tasks'] ?? [] as $task) {
            if (empty($task['archived'])) {
                $patch->upsert($scope, 'task', (string) $task['id'], ['archived' => true]);
            }
        }
        $result = $this->commit($patch->toArray(), $args);

        return [
            'changed' => $result['changed'],
            'dryRun' => $result['dryRun'],
            'revision' => $result['revision'],
            'diff' => $this->archiveDiff($board),
        ];
    }

    /**
     * Дифф архивации: что именно поедет в архив. В dry_run и в боевом ответе
     * один и тот же блок — агент видит последствия до применения.
     *
     * @param  array<string, mixed>  $board
     * @return array<string, mixed>
     */
    private function archiveDiff(array $board): array
    {
        $tasks = [];
        foreach ($board['tasks'] ?? [] as $task) {
            if (empty($task['archived'])) {
                $tasks[] = (string) ($task['key'] ?? $task['id']);
            }
        }
        $columns = [];
        foreach (['tracks', 'tags', 'types', 'assignees'] as $collection) {
            $columns[$collection] = count(array_filter(
                $board[$collection] ?? [],
                fn (array $item) => empty($item['archived']),
            ));
        }

        return [
            'archivedTasks' => ['count' => count($tasks), 'keys' => array_slice($tasks, 0, 50)],
            'archivedColumns' => $columns,
        ];
    }

    /** @param array<string, mixed> $args */
    private function deleteArchive(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];
        $scope = (string) $board['id'];

        $archivedTracks = [];
        foreach ($board['tracks'] ?? [] as $item) {
            if (! empty($item['archived'])) {
                $archivedTracks[(string) $item['id']] = true;
            }
        }
        $patch = new SyncPatch;
        foreach (array_keys($archivedTracks) as $id) {
            $patch->delete($scope, 'track', $id);
        }
        $patch->order($scope, 'tracks', array_map(
            fn (array $item) => (string) $item['id'],
            array_filter($board['tracks'] ?? [], fn (array $item) => empty($item['archived'])),
        ));

        $archivedValues = ['tag' => [], 'type' => [], 'assignee' => []];
        foreach (['tag' => 'tags', 'type' => 'types', 'assignee' => 'assignees'] as $kind => $collection) {
            $survivors = [];
            foreach ($board[$collection] ?? [] as $item) {
                if (! empty($item['archived'])) {
                    $archivedValues[$kind][] = $kind === 'assignee'
                        ? (string) $item['id']
                        : mb_strtolower((string) $item['name']);
                    $patch->delete($scope, $kind, (string) ($item['id'] ?? $item['name']));
                } else {
                    $survivors[] = (string) ($item['id'] ?? $item['name']);
                }
            }
            $patch->order($scope, $kind.'s', $survivors);
        }

        $survivingTasks = [];
        $deletedTaskIds = [];
        foreach ($board['tasks'] ?? [] as $task) {
            $id = (string) $task['id'];
            if (! empty($task['archived']) || isset($archivedTracks[(string) ($task['trackId'] ?? '')])) {
                $patch->delete($scope, 'task', $id);
                $deletedTaskIds[] = $id;

                continue;
            }
            $fields = [];
            $tags = array_values(array_filter(
                array_map('strval', $task['tags'] ?? []),
                fn (string $tag) => ! in_array(mb_strtolower($tag), $archivedValues['tag'], true),
            ));
            if (count($tags) !== count($task['tags'] ?? [])) {
                $fields['tags'] = $tags === [] ? null : $tags;
            }
            if (($task['type'] ?? null) !== null
                && in_array(mb_strtolower((string) $task['type']), $archivedValues['type'], true)) {
                $fields['type'] = null;
            }
            $assignees = array_values(array_filter(
                array_map('strval', $task['assignees'] ?? []),
                fn (string $id) => ! in_array($id, $archivedValues['assignee'], true),
            ));
            if (count($assignees) !== count($task['assignees'] ?? [])) {
                $fields['assignees'] = $assignees === [] ? null : $assignees;
            }
            if ($fields !== []) {
                $patch->upsert($scope, 'task', $id, $fields);
            }
            $survivingTasks[] = $id;
        }
        $patch->order($scope, 'tasks', $survivingTasks);
        BoardQuery::pruneSelections($patch, $scope, $board, $deletedTaskIds);
        $result = $this->commit($patch->toArray(), $args);

        return [
            'changed' => $result['changed'],
            'dryRun' => $result['dryRun'],
            'revision' => $result['revision'],
            'diff' => $this->purgeDiff($board),
        ];
    }

    /**
     * Дифф чистки архива: что будет удалено и какие значения снимутся
     * у выживших задач.
     *
     * @param  array<string, mixed>  $board
     * @return array<string, mixed>
     */
    private function purgeDiff(array $board): array
    {
        $archivedTracks = [];
        foreach ($board['tracks'] ?? [] as $item) {
            if (! empty($item['archived'])) {
                $archivedTracks[(string) $item['id']] = true;
            }
        }
        $deleted = [];
        foreach ($board['tasks'] ?? [] as $task) {
            if (! empty($task['archived']) || isset($archivedTracks[(string) ($task['trackId'] ?? '')])) {
                $deleted[] = (string) ($task['key'] ?? $task['id']);
            }
        }
        $values = [];
        foreach (['tag' => 'tags', 'type' => 'types', 'assignee' => 'assignees'] as $kind => $collection) {
            $values[$kind] = array_values(array_map(
                fn (array $item) => (string) ($item['name'] ?? $item['id'] ?? ''),
                array_filter($board[$collection] ?? [], fn (array $item) => ! empty($item['archived'])),
            ));
        }

        return [
            'deletedTasks' => ['count' => count($deleted), 'keys' => array_slice($deleted, 0, 50)],
            'deletedTracks' => array_values(array_map(
                fn (array $item) => (string) ($item['name'] ?? ''),
                array_filter($board['tracks'] ?? [], fn (array $item) => ! empty($item['archived'])),
            )),
            'strippedValues' => $values,
        ];
    }

    /**
     * Замыкание фрагмента: задачи плюс сущности, на которые они ссылаются
     * (порт subgraph из boardFragment.ts).
     *
     * @param  array<int, mixed>  $tasks
     * @param  array<string, mixed>  $extra
     * @return array<string, mixed>
     */
    private function subgraph(array $board, array $tasks, array $extra): array
    {
        $usedTracks = array_unique(array_map(fn (array $task) => (string) ($task['trackId'] ?? ''), $tasks));
        $usedTags = $usedTypes = $usedAssignees = $usedIds = [];
        foreach ($tasks as $task) {
            $usedIds[] = (string) ($task['id'] ?? '');
            foreach ($task['tags'] ?? [] as $tag) {
                $usedTags[mb_strtolower((string) $tag)] = true;
            }
            if (($task['type'] ?? null) !== null) {
                $usedTypes[mb_strtolower((string) $task['type'])] = true;
            }
            foreach ($task['assignees'] ?? [] as $assignee) {
                $usedAssignees[(string) $assignee] = true;
            }
        }

        $result = [
            'version' => 5,
            'tracks' => array_values(array_filter(
                $board['tracks'] ?? [],
                fn (array $track) => empty($track['archived']) && in_array((string) ($track['id'] ?? ''), $usedTracks, true),
            )),
            'tasks' => $tasks,
            'tags' => array_values(array_filter(
                $board['tags'] ?? [],
                fn (array $tag) => empty($tag['archived']) && empty($tag['separator']) && isset($usedTags[mb_strtolower((string) ($tag['name'] ?? ''))]),
            )),
            'types' => array_values(array_filter(
                $board['types'] ?? [],
                fn (array $type) => empty($type['archived']) && empty($type['separator']) && isset($usedTypes[mb_strtolower((string) ($type['name'] ?? ''))]),
            )),
            'assignees' => array_values(array_filter(
                $board['assignees'] ?? [],
                fn (array $assignee) => empty($assignee['archived']) && empty($assignee['separator']) && isset($usedAssignees[(string) ($assignee['id'] ?? '')]),
            )),
            'selections' => array_values(array_map(
                fn (array $selection) => array_merge($selection, [
                    'taskIds' => array_values(array_intersect(array_map('strval', $selection['taskIds'] ?? []), $usedIds)),
                ]),
                array_filter(
                    $board['selections'] ?? [],
                    fn (array $selection) => array_intersect(array_map('strval', $selection['taskIds'] ?? []), $usedIds) !== [],
                ),
            )),
        ];

        foreach ($extra as $collection => $items) {
            $result[$collection] = array_values(array_unique(array_merge($items, $result[$collection] ?? []), SORT_REGULAR));
        }

        return $result;
    }

    /**
     * @param  array{changed: bool, revision: int|null, dryRun: bool, document: array<string, mixed>}  $result
     * @return array<string, mixed>
     */
    private function finishBoard(array $result, string $id): array
    {
        foreach ($result['document']['boards'] ?? [] as $board) {
            if ((string) ($board['id'] ?? '') === $id) {
                return [
                    'changed' => $result['changed'],
                    'dryRun' => $result['dryRun'],
                    'revision' => $result['revision'],
                    'board' => array_filter([
                        'id' => (string) ($board['id'] ?? ''),
                        'key' => $board['key'] ?? null,
                        'name' => (string) ($board['name'] ?? ''),
                        'color' => $board['color'] ?? null,
                        'icon' => $board['icon'] ?? null,
                    ], fn ($value) => $value !== null),
                ];
            }
        }

        return ['changed' => $result['changed'], 'dryRun' => $result['dryRun'], 'revision' => $result['revision'], 'board' => null];
    }
}
