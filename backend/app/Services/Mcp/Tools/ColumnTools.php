<?php

namespace App\Services\Mcp\Tools;

use App\Services\Mcp\BoardQuery;
use App\Services\Mcp\McpTool;
use App\Services\Mcp\McpToolException;
use App\Services\Mcp\SyncPatch;
use Illuminate\Support\Str;

/**
 * Инструменты колонок-сущностей четырёх разрезов (`cut: track | tag | type |
 * assignee`): создание/правка/порядок/дублирование, снятие значений, архив,
 * удаление, массовые операции с задачами колонки и сортировка. Семантика
 * зеркалит фронтенд-команды (trackCommands/tagCommands/…): правило
 * сепараторов, числители имён, авто-архив значений при архиве тега/типа/
 * исполнителя, движение задач через «Перенести задачи».
 */
class ColumnTools extends ToolGroup
{
    public function tools(): array
    {
        return [
            new McpTool('column_create', 'Create a column entity in a cut. A name of only dashes becomes a separator (like the UI). Tag/type names are made unique with " 2" numerals on collision.', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string'],
                    'cut' => ['type' => 'string', 'enum' => ['track', 'tag', 'type', 'assignee']],
                    'name' => ['type' => 'string'],
                    'color' => ['type' => 'string'],
                    'icon' => ['type' => 'string'],
                    'complete_on_move' => ['type' => 'boolean', 'description' => 'Track only: close tasks moved into this column.'],
                    'complete_on_add' => ['type' => 'boolean', 'description' => 'Tag/type only: close a task when the value is added.'],
                    'excluded_from_cuts' => ['type' => 'boolean', 'description' => 'Track only: hide from alt cuts.'],
                    'id' => ['type' => 'string'],
                ],
                'required' => ['board', 'cut', 'name'],
            ], $this->create(...), writable: true),
            new McpTool('column_update', 'Update a column: name (dash name turns an empty column into a separator), color, icon, automation flags. Renaming a tag/type renames the value on its tasks.', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string'],
                    'cut' => ['type' => 'string', 'enum' => ['track', 'tag', 'type', 'assignee']],
                    'column' => ['type' => 'string', 'description' => 'Column id (for separators) or name.'],
                    'name' => ['type' => 'string'],
                    'color' => ['type' => ['string', 'null'], 'description' => 'Pass null to clear.'],
                    'icon' => ['type' => ['string', 'null'], 'description' => 'Pass null to clear.'],
                    'complete_on_move' => ['type' => 'boolean', 'description' => 'Track only.'],
                    'complete_on_add' => ['type' => 'boolean', 'description' => 'Tag/type only.'],
                    'excluded_from_cuts' => ['type' => 'boolean', 'description' => 'Track only.'],
                ],
                'required' => ['board', 'cut', 'column'],
            ], $this->update(...), writable: true),
            new McpTool('column_move', 'Move a column to an index among active columns of its cut (0 = first).', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string'],
                    'cut' => ['type' => 'string', 'enum' => ['track', 'tag', 'type', 'assignee']],
                    'column' => ['type' => 'string'],
                    'index' => ['type' => 'integer', 'description' => 'Target index among active columns of the cut.'],
                ],
                'required' => ['board', 'cut', 'column', 'index'],
            ], $this->moveColumn(...), writable: true),
            new McpTool('column_duplicate', 'Duplicate a column. `with_tasks`: "copy" (default) = clone the column tasks like the UI menu, "add_value" = shortcut duplicate (tasks get the new value added), "none" = empty copy.', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string'],
                    'cut' => ['type' => 'string', 'enum' => ['track', 'tag', 'type', 'assignee']],
                    'column' => ['type' => 'string'],
                    'name' => ['type' => 'string', 'description' => 'Name for the copy; default is "<source> копия" (made unique).'],
                    'with_tasks' => ['type' => 'string', 'enum' => ['copy', 'add_value', 'none'], 'description' => 'Default "copy".'],
                    'index' => ['type' => 'integer', 'description' => 'Position among active columns; default = right after the source.'],
                    'id' => ['type' => 'string'],
                    'dry_run' => ['type' => 'boolean'],
                ],
                'required' => ['board', 'cut', 'column'],
            ], $this->duplicate(...), writable: true),
            new McpTool('column_strip', 'Strip the value from ALL its tasks (they stay in their tracks, go to «Без …» sections).', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string'],
                    'cut' => ['type' => 'string', 'enum' => ['track', 'tag', 'type', 'assignee']],
                    'column' => ['type' => 'string'],
                    'dry_run' => ['type' => 'boolean'],
                ],
                'required' => ['board', 'cut', 'column'],
            ], $this->strip(...), writable: true),
            new McpTool('column_archive', 'Archive a column. Archiving tag/type/assignee ALSO strips the value from its tasks (soft for the entity, clean tasks — exactly like the UI).', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string'],
                    'cut' => ['type' => 'string', 'enum' => ['track', 'tag', 'type', 'assignee']],
                    'column' => ['type' => 'string'],
                    'dry_run' => ['type' => 'boolean'],
                ],
                'required' => ['board', 'cut', 'column'],
            ], $this->archive(...), writable: true),
            new McpTool('column_delete', 'Real delete of a column entity (separators and empty columns). Blocked with column_not_empty if any task (even archived) holds the value.', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string'],
                    'cut' => ['type' => 'string', 'enum' => ['track', 'tag', 'type', 'assignee']],
                    'column' => ['type' => 'string'],
                    'dry_run' => ['type' => 'boolean'],
                ],
                'required' => ['board', 'cut', 'column'],
            ], $this->deleteColumn(...), writable: true, destructive: true),
            new McpTool('column_move_tasks', 'Move ALL tasks of one column to another («Перенести задачи»): `mode: move` (default) or `mode: copy` (clones). Target "@none" = «Без …» section of the cut.', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string'],
                    'cut' => ['type' => 'string', 'enum' => ['track', 'tag', 'type', 'assignee']],
                    'from' => ['type' => 'string', 'description' => 'Source column id/name or "@none".'],
                    'to' => ['type' => 'string', 'description' => 'Target column id/name or "@none".'],
                    'mode' => ['type' => 'string', 'enum' => ['move', 'copy'], 'description' => 'Default "move".'],
                    'dry_run' => ['type' => 'boolean'],
                ],
                'required' => ['board', 'cut', 'from', 'to'],
            ], $this->moveTasks(...), writable: true),
            new McpTool('column_archive_tasks', 'Archive all active tasks of a column (or of the «Без …» section with "@none"). Tasks stay in their tracks.', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string'],
                    'cut' => ['type' => 'string', 'enum' => ['track', 'tag', 'type', 'assignee']],
                    'column' => ['type' => 'string', 'description' => 'Column id/name or "@none".'],
                    'dry_run' => ['type' => 'boolean'],
                ],
                'required' => ['board', 'cut', 'column'],
            ], $this->archiveTasks(...), writable: true),
            new McpTool('column_sort', 'One-shot physical sort of a column tasks: "new", "old", "alpha", "assignee" (order inside the column; other cuts just get the new physical order).', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string'],
                    'cut' => ['type' => 'string', 'enum' => ['track', 'tag', 'type', 'assignee']],
                    'column' => ['type' => 'string', 'description' => 'Column id/name or "@none".'],
                    'sort' => ['type' => 'string', 'enum' => ['new', 'old', 'alpha', 'assignee']],
                    'dry_run' => ['type' => 'boolean'],
                ],
                'required' => ['board', 'cut', 'column', 'sort'],
            ], $this->sortColumn(...), writable: true),
        ];
    }

    /** Разрешить колонку-секцию: id/имя или "@none". @return array{0: ?array<string, mixed>, 1: ?string} */
    private function resolveSection(array $board, string $cut, string $ref): array
    {
        if ($ref === BoardQuery::NONE) {
            if ($cut === 'track' && ($board['tracks'] ?? []) !== []) {
                // У трека секции «Без …» как цели нет: на доске с треками
                // безтрековые задачи невидимы в интерфейсе. «Без трека» живёт
                // только на досках без треков — через task_create/task_update.
                throw new McpToolException('invalid_argument', 'track has no «Без …» section: move to a real track');
            }

            return [null, null];
        }
        $column = BoardQuery::column($board, $cut, $ref);

        return [$column, BoardQuery::columnValue($column, $cut)];
    }

    /** Патч-идентификатор сущности: сепараторы/исполнители — id, теги/типы — имя. */
    private static function patchId(array $entity): string
    {
        return (string) ($entity['id'] ?? $entity['name'] ?? '');
    }

    /** @param array<string, mixed> $args */
    private function create(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];
        $scope = (string) $board['id'];
        $cut = self::ref($args, 'cut');
        $name = trim(self::ref($args, 'name'));
        BoardQuery::columns($board, $cut);

        $entity = array_filter([
            'id' => self::optString($args, 'id'),
            'name' => $name,
            'color' => self::optString($args, 'color'),
            'icon' => self::optString($args, 'icon'),
        ], fn ($value) => $value !== null);
        if (EntityRules::isSeparatorName($name)) {
            $entity['separator'] = true;
        }
        // Имя можно использовать повторно после переименования.
        $entity['id'] ??= (string) Str::uuid();
        if ($cut === 'track' && (self::bool($args, 'excluded_from_cuts') ?? false)) {
            $entity['excludedFromCuts'] = true;
        }
        if ($cut === 'track' && (self::bool($args, 'complete_on_move') ?? false)) {
            $entity['completeOnMove'] = true;
        }
        if (($cut === 'tag' || $cut === 'type') && (self::bool($args, 'complete_on_add') ?? false)) {
            $entity['completeOnAdd'] = true;
        }
        // Числитель уникальности — для тегов и типов (идентичность по имени).
        if (($cut === 'tag' || $cut === 'type') && empty($entity['separator'])) {
            $entity['name'] = EntityRules::uniqueName(BoardQuery::columns($board, $cut), $name);
        }

        $patch = (new SyncPatch)->upsert($scope, $cut, self::patchId($entity), $entity);
        $order = array_map(fn (array $item) => self::patchId($item), BoardQuery::columns($board, $cut));
        $order[] = self::patchId($entity);
        $patch->order($scope, $cut.'s', $order);
        $result = $this->commit($patch->toArray(), $args);

        return [
            'changed' => $result['changed'],
            'dryRun' => $result['dryRun'],
            'revision' => $result['revision'],
            'column' => array_merge($entity, ['name' => $entity['name']]),
        ];
    }

    /** @param array<string, mixed> $args */
    private function update(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];
        $scope = (string) $board['id'];
        $cut = self::ref($args, 'cut');
        $column = BoardQuery::column($board, $cut, self::ref($args, 'column'));
        $currentId = self::patchId($column);

        $fields = [];
        foreach (['color', 'icon'] as $field) {
            if (array_key_exists($field, $args)) {
                $fields[$field] = self::optString($args, $field);
            }
        }
        foreach (['excludedFromCuts' => 'excluded_from_cuts', 'completeOnMove' => 'complete_on_move', 'completeOnAdd' => 'complete_on_add'] as $field => $arg) {
            if (($value = self::bool($args, $arg)) !== null) {
                $fields[$field] = $value;
            }
        }

        $renamed = false;
        $newName = self::optString($args, 'name');
        if ($newName !== null && trim($newName) !== '') {
            $trimmed = trim($newName);
            $newName = $trimmed;
            if (mb_strtolower($trimmed) !== mb_strtolower((string) ($column['name'] ?? ''))) {
                $renamed = true;
                if (($cut === 'tag' || $cut === 'type') && ! EntityRules::isSeparatorName($trimmed)) {
                    $newName = EntityRules::uniqueName(
                        array_filter(BoardQuery::columns($board, $cut), fn (array $item) => self::patchId($item) !== $currentId),
                        $trimmed,
                    );
                }
                $fields['name'] = $newName;
            }
        }
        // Правило сепаратора при переименовании (как trackCommands.update).
        if ($newName !== null) {
            $holds = $this->holdsTasks($board, $cut, BoardQuery::columnValue($column, $cut));
            $becomes = EntityRules::isSeparatorName($newName) && ! $holds;
            if ($becomes && empty($column['separator'])) {
                $fields['separator'] = true;
                if (! isset($fields['id'])) {
                    $fields['id'] = $column['id'] ?? (string) Str::uuid();
                }
            } elseif (! $becomes && ! empty($column['separator'])) {
                $fields['separator'] = null;
                $fields['id'] = null;
            }
        }

        $patch = (new SyncPatch)->upsert($scope, $cut, $currentId, $fields);
        if ($renamed && ($cut === 'tag' || $cut === 'type')) {
            foreach ($board['tasks'] ?? [] as $task) {
                $value = BoardQuery::columnValue($column, $cut);
                if ($cut === 'tag') {
                    $tags = array_map('strval', $task['tags'] ?? []);
                    $changed = false;
                    foreach ($tags as $index => $tag) {
                        if (mb_strtolower($tag) === mb_strtolower((string) $value)) {
                            $tags[$index] = (string) $fields['name'];
                            $changed = true;
                        }
                    }
                    if ($changed) {
                        $patch->upsert($scope, 'task', (string) $task['id'], ['tags' => $tags]);
                    }
                } elseif (isset($task['type']) && mb_strtolower((string) $task['type']) === mb_strtolower((string) $value)) {
                    $patch->upsert($scope, 'task', (string) $task['id'], ['type' => (string) $fields['name']]);
                }
            }
        }
        $result = $this->commit($patch->toArray(), $args);

        return [
            'changed' => $result['changed'],
            'dryRun' => $result['dryRun'],
            'revision' => $result['revision'],
            'column' => array_merge($column, $fields),
        ];
    }

    /** @param array<string, mixed> $args */
    private function moveColumn(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];
        $scope = (string) $board['id'];
        $cut = self::ref($args, 'cut');
        $column = BoardQuery::column($board, $cut, self::ref($args, 'column'));
        $index = max(0, (int) ($args['index'] ?? 0));

        $items = BoardQuery::columns($board, $cut);
        $active = array_values(array_filter($items, fn (array $item) => empty($item['archived']) && self::patchId($item) !== self::patchId($column)));
        array_splice($active, min($index, count($active)), 0, [$column]);
        $result = [];
        $cursor = 0;
        foreach ($items as $item) {
            if (! empty($item['archived'])) {
                $result[] = $item;
            } else {
                $result[] = $active[$cursor++];
            }
        }
        $patch = (new SyncPatch)->order($scope, $cut.'s', array_map(fn (array $item) => self::patchId($item), $result));
        $commit = $this->commit($patch->toArray(), $args);

        return ['changed' => $commit['changed'], 'dryRun' => $commit['dryRun'], 'revision' => $commit['revision']];
    }

    /** @param array<string, mixed> $args */
    private function duplicate(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];
        $scope = (string) $board['id'];
        $cut = self::ref($args, 'cut');
        $column = BoardQuery::column($board, $cut, self::ref($args, 'column'));
        $mode = self::optString($args, 'with_tasks') ?? 'copy';
        if (! in_array($mode, ['copy', 'add_value', 'none'], true)) {
            throw new McpToolException('invalid_argument', 'with_tasks must be one of: copy, add_value, none');
        }
        if ($mode === 'add_value' && ($cut === 'track' || $cut === 'type')) {
            throw new McpToolException('invalid_argument', 'add_value is only for tag and assignee cuts');
        }

        $copy = $column;
        unset($copy['archived']);
        $copy['id'] = self::optString($args, 'id') ?? (string) Str::uuid();
        $wanted = self::optString($args, 'name') ?? ((string) ($column['name'] ?? '')).' копия';
        $copy['name'] = ($cut === 'tag' || $cut === 'type')
            ? EntityRules::uniqueName(BoardQuery::columns($board, $cut), $wanted)
            : $wanted;

        $patch = new SyncPatch;
        $items = BoardQuery::columns($board, $cut);
        $active = [];
        foreach ($items as $item) {
            if (empty($item['archived'])) {
                $active[] = $item;
            }
        }
        $index = $args['index'] ?? null;
        if ($index !== null && $index > count($active)) {
            throw new McpToolException('invalid_argument', 'Column index out of range');
        }
        if ($index === null) {
            $index = 1;
            foreach ($active as $position => $item) {
                if (self::patchId($item) === self::patchId($column)) {
                    $index = $position + 1;
                    break;
                }
            }
        }
        $inserted = array_merge(array_slice($active, 0, $index), [$copy], array_slice($active, $index));
        $order = [];
        $cursor = 0;
        foreach ($items as $item) {
            if (! empty($item['archived'])) {
                $order[] = self::patchId($item);
            } else {
                $order[] = self::patchId($inserted[$cursor++]);
            }
        }
        $order[] = self::patchId($inserted[$cursor]);
        $patch->upsert($scope, $cut, self::patchId($copy), $copy + ['archived' => null]);
        $patch->order($scope, $cut.'s', $order);

        $value = BoardQuery::columnValue($column, $cut);
        $newValue = BoardQuery::columnValue($copy, $cut);
        $clones = [];
        if ($mode === 'copy') {
            foreach ($board['tasks'] ?? [] as $task) {
                if (empty($task['archived']) && BoardQuery::inSection($task, $cut, $value)) {
                    $clone = $task;
                    unset($clone['key']);
                    $clone['id'] = (string) Str::uuid();
                    $clone = $this->withValue($clone, $cut, $value, $newValue);
                    $clones[] = $clone;
                    $patch->upsert($scope, 'task', (string) $clone['id'], $clone + ['archived' => null]);
                }
            }
        } elseif ($mode === 'add_value') {
            foreach ($board['tasks'] ?? [] as $task) {
                if (empty($task['archived']) && BoardQuery::inSection($task, $cut, $value)) {
                    $clone = $this->withAddedValue($task, $cut, $newValue);
                    if ($clone !== null) {
                        $patch->upsert($scope, 'task', (string) $task['id'], $clone);
                    }
                }
            }
        }
        if ($clones !== []) {
            $ids = array_map(fn (array $task) => (string) $task['id'], $board['tasks'] ?? []);
            foreach ($clones as $clone) {
                $ids[] = (string) $clone['id'];
            }
            $patch->order($scope, 'tasks', $ids);
        }

        $result = $this->commit($patch->toArray(), $args);

        return [
            'changed' => $result['changed'],
            'dryRun' => $result['dryRun'],
            'revision' => $result['revision'],
            'column' => $copy,
            'clonedTasks' => count($clones),
        ];
    }

    /** @param array<string, mixed> $args */
    private function strip(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];
        $scope = (string) $board['id'];
        $cut = self::ref($args, 'cut');
        $column = BoardQuery::column($board, $cut, self::ref($args, 'column'));
        $value = BoardQuery::columnValue($column, $cut);
        if ($cut === 'track') {
            throw new McpToolException('invalid_argument', 'strip is not defined for tracks — move tasks with column_move_tasks');
        }

        $patch = new SyncPatch;
        $count = 0;
        foreach ($board['tasks'] ?? [] as $task) {
            $next = $this->withRemovedValue($task, $cut, $value);
            if ($next !== null) {
                $patch->upsert($scope, 'task', (string) $task['id'], $next);
                $count++;
            }
        }
        $result = $this->commit($patch->toArray(), $args);

        return ['changed' => $result['changed'], 'dryRun' => $result['dryRun'], 'revision' => $result['revision'], 'tasks' => $count];
    }

    /** @param array<string, mixed> $args */
    private function archive(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];
        $scope = (string) $board['id'];
        $cut = self::ref($args, 'cut');
        $column = BoardQuery::column($board, $cut, self::ref($args, 'column'));
        $patch = (new SyncPatch)->upsert($scope, $cut, self::patchId($column), ['archived' => true]);
        $count = 0;

        // Архив тега/типа/исполнителя мягкий для сущности, но снимает значение
        // со всех задач (архивная колонка задач не держит). Трек задачи не трогает.
        if ($cut !== 'track') {
            $value = BoardQuery::columnValue($column, $cut);
            foreach ($board['tasks'] ?? [] as $task) {
                $next = $this->withRemovedValue($task, $cut, $value);
                if ($next !== null) {
                    $patch->upsert($scope, 'task', (string) $task['id'], $next);
                    $count++;
                }
            }
        }
        $result = $this->commit($patch->toArray(), $args);

        return ['changed' => $result['changed'], 'dryRun' => $result['dryRun'], 'revision' => $result['revision'], 'strippedTasks' => $count];
    }

    /** @param array<string, mixed> $args */
    private function deleteColumn(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];
        $scope = (string) $board['id'];
        $cut = self::ref($args, 'cut');
        $column = BoardQuery::column($board, $cut, self::ref($args, 'column'));
        $value = BoardQuery::columnValue($column, $cut);
        foreach ($board['tasks'] ?? [] as $task) {
            if (BoardQuery::inSection($task, $cut, $value)) {
                throw new McpToolException('column_not_empty', 'Tasks hold this column value: strip or move them first (or archive the column)');
            }
        }
        $patch = (new SyncPatch)->delete($scope, $cut, self::patchId($column));
        $patch->order($scope, $cut.'s', array_map(
            fn (array $item) => self::patchId($item),
            array_filter(BoardQuery::columns($board, $cut), fn (array $item) => self::patchId($item) !== self::patchId($column)),
        ));
        $result = $this->commit($patch->toArray(), $args);

        return ['changed' => $result['changed'], 'dryRun' => $result['dryRun'], 'revision' => $result['revision'], 'deletedColumn' => (string) ($column['name'] ?? '')];
    }

    /** @param array<string, mixed> $args */
    private function moveTasks(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];
        $scope = (string) $board['id'];
        $cut = self::ref($args, 'cut');
        [$fromColumn, $fromValue] = $this->resolveSection($board, $cut, self::ref($args, 'from'));
        [$toColumn, $toValue] = $this->resolveSection($board, $cut, self::ref($args, 'to'));
        $mode = self::optString($args, 'mode') ?? 'move';
        if (! in_array($mode, ['move', 'copy'], true)) {
            throw new McpToolException('invalid_argument', 'mode must be move or copy');
        }
        if ($fromValue === $toValue) {
            throw new McpToolException('invalid_argument', 'from and to are the same section');
        }
        if ($cut === 'track' && $toValue !== null && (! empty($toColumn['archived']) || ! empty($toColumn['separator']))) {
            throw new McpToolException('track_not_found', 'Target track is archived or a separator');
        }

        $patch = new SyncPatch;
        $moving = array_values(array_filter(
            $board['tasks'] ?? [],
            fn (array $task) => empty($task['archived']) && BoardQuery::inSection($task, $cut, $fromValue),
        ));
        if ($moving === []) {
            return ['changed' => false, 'dryRun' => self::dryRun($args), 'revision' => null, 'tasks' => 0];
        }

        if ($mode === 'copy') {
            $clones = [];
            foreach ($moving as $task) {
                $clone = $task;
                unset($clone['key']);
                $clone['id'] = (string) Str::uuid();
                $clone = $this->withValue($clone, $cut, $fromValue === null ? '__none__' : $fromValue, $toValue);
                $clones[] = $clone;
                $patch->upsert($scope, 'task', (string) $clone['id'], $clone + ['archived' => null]);
            }
            $ids = array_map(fn (array $task) => (string) $task['id'], $board['tasks'] ?? []);
            foreach ($clones as $clone) {
                $ids[] = (string) $clone['id'];
            }
            $patch->order($scope, 'tasks', $ids);
        } elseif ($cut === 'track') {
            // «Перенести задачи» в разрезе треков: смена trackId + физическая
            // вставка всех перенесённых в начало трека-цели (порт moveColumn).
            $rest = [];
            $movedIds = [];
            foreach ($board['tasks'] ?? [] as $task) {
                if (empty($task['archived']) && BoardQuery::inSection($task, 'track', $fromValue)) {
                    $movedIds[] = (string) $task['id'];
                    $patch->upsert($scope, 'task', (string) $task['id'], ['trackId' => $toValue]);
                } else {
                    $rest[] = $task;
                }
            }
            $anchorIndex = 0;
            foreach ($rest as $index => $task) {
                if (BoardQuery::inSection($task, 'track', $toValue) && empty($task['archived'])) {
                    $anchorIndex = $index;
                    break;
                }
                $anchorIndex = count($rest);
            }
            $order = array_map(fn (array $task) => (string) $task['id'], array_slice($rest, 0, $anchorIndex));
            $order = array_merge($order, $movedIds, array_map(fn (array $task) => (string) $task['id'], array_slice($rest, $anchorIndex)));
            $patch->order($scope, 'tasks', $order);
        } else {
            // Прочие разрезы: смена значения поля без смены позиции (порт changeCutValue).
            foreach ($moving as $task) {
                $changed = $this->withValue($task, $cut, $fromValue === null ? '__none__' : $fromValue, $toValue);
                $patch->upsert($scope, 'task', (string) $task['id'], $changed);
            }
        }

        $result = $this->commit($patch->toArray(), $args);

        return ['changed' => $result['changed'], 'dryRun' => $result['dryRun'], 'revision' => $result['revision'], 'tasks' => count($moving)];
    }

    /** @param array<string, mixed> $args */
    private function archiveTasks(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];
        $scope = (string) $board['id'];
        $cut = self::ref($args, 'cut');
        [, $value] = $this->resolveSection($board, $cut, self::ref($args, 'column'));

        $patch = new SyncPatch;
        $count = 0;
        foreach ($board['tasks'] ?? [] as $task) {
            if (empty($task['archived']) && BoardQuery::inSection($task, $cut, $value)) {
                $patch->upsert($scope, 'task', (string) $task['id'], ['archived' => true]);
                $count++;
            }
        }
        $result = $this->commit($patch->toArray(), $args);

        return ['changed' => $result['changed'], 'dryRun' => $result['dryRun'], 'revision' => $result['revision'], 'tasks' => $count];
    }

    /** @param array<string, mixed> $args */
    private function sortColumn(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];
        $scope = (string) $board['id'];
        $cut = self::ref($args, 'cut');
        [, $value] = $this->resolveSection($board, $cut, self::ref($args, 'column'));
        $sort = self::ref($args, 'sort');

        $activeTracks = [];
        foreach ($board['tracks'] ?? [] as $track) {
            if (empty($track['archived']) && empty($track['excludedFromCuts'])) {
                $activeTracks[(string) $track['id']] = true;
            }
        }
        $indexes = [];
        $subset = [];
        foreach ($board['tasks'] ?? [] as $index => $task) {
            $matches = empty($task['archived'])
                && BoardQuery::inSection($task, $cut, $value)
                && ($cut === 'track' || isset($activeTracks[(string) ($task['trackId'] ?? '')]));
            if ($matches) {
                $indexes[] = $index;
                $subset[] = $task;
            }
        }
        if (count($subset) < 2) {
            return ['changed' => false, 'dryRun' => self::dryRun($args), 'revision' => null, 'tasks' => count($subset)];
        }
        $sorted = BoardQuery::sortTasks($subset, $sort);
        $tasks = $board['tasks'] ?? [];
        foreach ($indexes as $position => $index) {
            $tasks[$index] = $sorted[$position];
        }
        $patch = (new SyncPatch)->order($scope, 'tasks', array_map(fn (array $task) => (string) $task['id'], $tasks));
        $result = $this->commit($patch->toArray(), $args);

        return ['changed' => $result['changed'], 'dryRun' => $result['dryRun'], 'revision' => $result['revision'], 'tasks' => count($subset)];
    }

    // ---- помощники значений ----

    private function holdsTasks(array $board, string $cut, ?string $value): bool
    {
        foreach ($board['tasks'] ?? [] as $task) {
            if (BoardQuery::inSection($task, $cut, $value)) {
                return true;
            }
        }

        return false;
    }

    /** Смена значения разреза (порт changeCutValue для одного источника). */
    private function withValue(array $task, string $cut, string $from, ?string $to): array
    {
        if ($cut === 'track') {
            $task['trackId'] = (string) $to;

            return $task;
        }
        if ($cut === 'type') {
            // null — легальное «поле убрано» в doc.patch: пишем его явно.
            $task['type'] = $to;

            return $task;
        }
        if ($cut === 'tag') {
            $tags = array_values(array_filter(
                array_map('strval', $task['tags'] ?? []),
                fn (string $tag) => mb_strtolower($tag) !== mb_strtolower($from === '__none__' ? "\x00" : $from),
            ));
            if ($to !== null && ! in_array(mb_strtolower($to), array_map('mb_strtolower', $tags), true)) {
                $tags[] = $to;
            }
            $task['tags'] = $tags === [] ? null : $tags;

            return $task;
        }
        $assignees = array_values(array_filter(
            array_map('strval', $task['assignees'] ?? []),
            fn (string $id) => $id !== ($from === '__none__' ? "\x00" : $from),
        ));
        if ($to !== null && ! in_array($to, $assignees, true)) {
            $assignees[] = $to;
        }
        $task['assignees'] = $assignees === [] ? null : $assignees;

        return $task;
    }

    /** Добавление значения без удаления прочих (порт applyCutAddValue). */
    private function withAddedValue(array $task, string $cut, string $value): ?array
    {
        if ($cut === 'tag') {
            $tags = array_map('strval', $task['tags'] ?? []);
            if (in_array(mb_strtolower($value), array_map('mb_strtolower', $tags), true)) {
                return null;
            }
            $tags[] = $value;
            $task['tags'] = $tags;

            return $task;
        }
        $assignees = array_map('strval', $task['assignees'] ?? []);
        if (in_array($value, $assignees, true)) {
            return null;
        }
        $assignees[] = $value;
        $task['assignees'] = $assignees;

        return $task;
    }

    /** Удаление значения; null — задача не менялась. */
    private function withRemovedValue(array $task, string $cut, ?string $value): ?array
    {
        if ($value === null) {
            return null;
        }
        if ($cut === 'tag') {
            $tags = array_map('strval', $task['tags'] ?? []);
            $rest = array_values(array_filter($tags, fn (string $tag) => mb_strtolower($tag) !== mb_strtolower($value)));
            if (count($rest) === count($tags)) {
                return null;
            }
            $task['tags'] = $rest === [] ? null : $rest;

            return $task;
        }
        if ($cut === 'type') {
            if (! isset($task['type']) || mb_strtolower((string) $task['type']) !== mb_strtolower($value)) {
                return null;
            }
            $task['type'] = null;

            return $task;
        }
        $assignees = array_map('strval', $task['assignees'] ?? []);
        $rest = array_values(array_filter($assignees, fn (string $id) => $id !== $value));
        if (count($rest) === count($assignees)) {
            return null;
        }
        $task['assignees'] = $rest === [] ? null : $rest;

        return $task;
    }
}
