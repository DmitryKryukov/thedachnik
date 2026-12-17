<?php

namespace App\Services\Mcp\Tools;

use App\Services\Mcp\BoardQuery;
use App\Services\Mcp\McpTool;
use App\Services\Mcp\McpToolException;
use App\Services\Mcp\SyncPatch;
use App\Services\Mcp\TaskSearch;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;

/**
 * Инструменты задач: чтение (список/карточка), создание, правка, дописывание
 * описания, перемещение, дублирование, слияние, архивация. Семантика
 * зеркалит доменные команды фронтенда (taskCommands): одна операция — один
 * патч doc.patch; автоматика completeOnMove/completeOnAdd повторена.
 */
class TaskTools extends ToolGroup
{
    /** Ярлыки поиска: оба языка продукта (ru/en) — агент ищет и так и этак. */
    private const SEARCH_LABELS = [
        'cut.withoutType' => 'без типа',
        'priority.minor' => 'низкий',
        'priority.normal' => 'обычный',
        'priority.major' => 'высокий',
    ];

    private const EN_LABELS = [
        'cut.withoutType' => 'without type',
        'priority.minor' => 'minor',
        'priority.normal' => 'normal',
        'priority.major' => 'major',
    ];

    public function tools(): array
    {
        return [
            new McpTool('task_list', 'List board tasks with filters (status, archived, columns, selection, search query `+` = AND, `|` = OR) and pagination. Short card form without description.', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string', 'description' => 'Board id or key (e.g. DIZ-2).'],
                    'status' => ['type' => 'string', 'enum' => ['Open', 'Closed'], 'description' => 'Filter by status; omitted = any.'],
                    'archived' => ['type' => 'boolean', 'description' => 'false (default) = active tasks only, true = archived tasks only.'],
                    'track' => ['type' => 'string', 'description' => 'Track column id or name; "@none" = tasks of «Без …» section.'],
                    'tag' => ['type' => 'string', 'description' => 'Tag name (or "@none" = without tags).'],
                    'type' => ['type' => 'string', 'description' => 'Type name (or "@none" = without type).'],
                    'assignee' => ['type' => 'string', 'description' => 'Assignee id or name (or "@none" = without assignee).'],
                    'selection' => ['type' => 'string', 'description' => 'Only tasks of this selection (id or name).'],
                    'query' => ['type' => 'string', 'description' => 'Search query: `+` AND within group, `|` OR between groups.'],
                    'limit' => ['type' => 'integer', 'description' => 'Page size, default 50, max 200.'],
                    'offset' => ['type' => 'integer', 'description' => 'Page offset, default 0.'],
                ],
                'required' => ['board'],
            ], $this->list(...)),
            new McpTool('task_get', 'Get one task as a full card: description (Markdown), createdAt, status, priority, tags, assignees, selection memberships.', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string'],
                    'task' => ['type' => 'string', 'description' => 'Task id or key (e.g. DIZ-354).'],
                ],
                'required' => ['board', 'task'],
            ], $this->get(...)),
            new McpTool('task_create', 'Create a task in a board. Missing tags/types are created automatically (like the UI), assignees must exist. Places at the top of the target column by default (like the UI).', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string'],
                    'title' => ['type' => 'string'],
                    'description' => ['type' => 'string', 'description' => 'Markdown text.'],
                    'track' => ['type' => 'string', 'description' => 'Track column id or name. Required unless board has no tracks.'],
                    'type' => ['type' => 'string'],
                    'priority' => ['type' => 'string', 'enum' => ['minor', 'normal', 'major']],
                    'tags' => ['type' => 'array', 'items' => ['type' => 'string']],
                    'assignees' => ['type' => 'array', 'items' => ['type' => 'string'], 'description' => 'Assignee ids (or unique names).'],
                    'status' => ['type' => 'string', 'enum' => ['Open', 'Closed']],
                    'position' => ['type' => 'string', 'enum' => ['start', 'end', 'after'], 'description' => 'Position in the track column, default "start".'],
                    'after_task' => ['type' => 'string', 'description' => 'Anchor task for position "after".'],
                    'selection' => ['type' => 'string', 'description' => 'Also add the task to this selection.'],
                    'id' => ['type' => 'string', 'description' => 'Optional client-generated id (uuid by default).'],
                    'created_at' => ['type' => 'string', 'description' => 'Optional ISO createdAt for deterministic scripts and tests.'],
                    'dry_run' => ['type' => 'boolean'],
                ],
                'required' => ['board', 'title'],
            ], $this->create(...), writable: true),
            new McpTool('task_update', 'Patch task fields: title, description (full replacement), status, priority, track, type, tags, assignees. Pass null to clear an optional field. Missing tags/types are created automatically. Moving to another track places at its top and applies the `completeOnMove` automation.', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string'],
                    'task' => ['type' => 'string'],
                    'title' => ['type' => 'string'],
                    'description' => ['type' => 'string'],
                    'status' => ['type' => 'string', 'enum' => ['Open', 'Closed']],
                    'priority' => ['type' => ['string', 'null'], 'enum' => ['minor', 'normal', 'major', null]],
                    'track' => ['type' => 'string'],
                    'type' => ['type' => ['string', 'null'], 'description' => 'Type name, or null to clear.'],
                    'tags' => ['type' => 'array', 'items' => ['type' => 'string'], 'description' => 'Full new tag list; empty array clears.'],
                    'assignees' => ['type' => 'array', 'items' => ['type' => 'string'], 'description' => 'Full new assignee id list; empty array clears.'],
                    'position' => ['type' => 'string', 'enum' => ['start', 'end', 'after'], 'description' => 'Position inside the (new) track; default "start" when track changes.'],
                    'after_task' => ['type' => 'string'],
                    'dry_run' => ['type' => 'boolean'],
                ],
                'required' => ['board', 'task'],
            ], $this->update(...), writable: true),
            new McpTool('task_append_description', 'Append a Markdown block to the end of the task description without re-reading it (separated by a blank line).', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string'],
                    'task' => ['type' => 'string'],
                    'text' => ['type' => 'string'],
                    'dry_run' => ['type' => 'boolean'],
                ],
                'required' => ['board', 'task', 'text'],
            ], $this->appendDescription(...), writable: true),
            new McpTool('task_move', 'Move a task: change track (repositions in the column) and/or add column values (tag/type/assignee). Adding a tag/type applies the `completeOnAdd` automation. To REMOVE a value use task_update.', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string'],
                    'task' => ['type' => 'string'],
                    'track' => ['type' => 'string'],
                    'tag' => ['type' => 'string', 'description' => 'Tag name to add.'],
                    'type' => ['type' => 'string', 'description' => 'Type to set (replaces current).'],
                    'assignee' => ['type' => 'string', 'description' => 'Assignee id to add.'],
                    'position' => ['type' => 'string', 'enum' => ['start', 'end', 'after'], 'description' => 'Position inside the track column (track moves only).'],
                    'after_task' => ['type' => 'string'],
                    'dry_run' => ['type' => 'boolean'],
                ],
                'required' => ['board', 'task'],
            ], $this->move(...), writable: true),
            new McpTool('task_duplicate', 'Duplicate a task (all fields survive, fresh id and task key): inserted right after the source by default. `mark_copy` appends " (копия)" to the title like the UI setting.', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string'],
                    'task' => ['type' => 'string'],
                    'mark_copy' => ['type' => 'boolean', 'description' => 'Default true.'],
                    'position' => ['type' => 'string', 'enum' => ['start', 'end', 'after'], 'description' => 'Inside the track column; default "after" the source.'],
                    'after_task' => ['type' => 'string'],
                    'id' => ['type' => 'string'],
                    'dry_run' => ['type' => 'boolean'],
                ],
                'required' => ['board', 'task'],
            ], $this->duplicate(...), writable: true),
            new McpTool('task_merge', 'Merge source task into target (UI Shift-drag): titles joined with " / ", descriptions with a "———" separator, assignees united target-first, max priority, tags united. The source task is removed.', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string'],
                    'source' => ['type' => 'string', 'description' => 'Task to merge FROM (removed).'],
                    'target' => ['type' => 'string', 'description' => 'Task to merge INTO (survives).'],
                    'dry_run' => ['type' => 'boolean'],
                ],
                'required' => ['board', 'source', 'target'],
            ], $this->merge(...), writable: true, destructive: true),
            new McpTool('task_archive', 'Archive a task (soft delete: hidden from columns, purged by board_delete_archive).', [
                'type' => 'object',
                'properties' => [
                    'board' => ['type' => 'string'],
                    'task' => ['type' => 'string'],
                    'dry_run' => ['type' => 'boolean'],
                ],
                'required' => ['board', 'task'],
            ], $this->archive(...), writable: true),
        ];
    }

    /** @param array<string, mixed> $args */
    private function list(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];

        $archivedOnly = self::bool($args, 'archived') ?? false;
        $status = self::optString($args, 'status');
        $limit = min(200, max(1, (int) ($args['limit'] ?? 50)));
        $offset = max(0, (int) ($args['offset'] ?? 0));
        $selection = self::optString($args, 'selection');
        $selectionIds = null;
        if ($selection !== null) {
            $selectionIds = BoardQuery::selection($board, $selection)['taskIds'] ?? [];
        }
        $section = [];
        foreach (['track', 'tag', 'type', 'assignee'] as $cut) {
            $value = self::optString($args, $cut);
            if ($value !== null) {
                $resolved = $value === BoardQuery::NONE ? null : BoardQuery::columnValue(
                    $cut === 'track' && $value === null ? [] : BoardQuery::column($board, $cut, $value),
                    $cut,
                );
                $section[] = [$cut, $value === BoardQuery::NONE ? null : $resolved];
            }
        }
        $query = self::optString($args, 'query');
        $names = BoardQuery::assigneeNames($board);

        $matched = [];
        foreach ($board['tasks'] ?? [] as $task) {
            if (((bool) ($task['archived'] ?? false)) !== $archivedOnly) {
                continue;
            }
            if ($status !== null && ($task['status'] ?? 'Open') !== $status) {
                continue;
            }
            if ($selectionIds !== null && ! in_array((string) ($task['id'] ?? ''), array_map('strval', $selectionIds), true)) {
                continue;
            }
            $inSections = true;
            foreach ($section as [$cut, $value]) {
                if (! BoardQuery::inSection($task, $cut, $value)) {
                    $inSections = false;
                    break;
                }
            }
            if (! $inSections) {
                continue;
            }
            if ($query !== null && $query !== ''
                && ! TaskSearch::matches($task, $query, self::SEARCH_LABELS, $names)
                && ! TaskSearch::matches($task, $query, self::EN_LABELS, $names)) {
                continue;
            }
            $matched[] = BoardQuery::describeTask($board, $task, false);
        }

        return [
            'total' => count($matched),
            'limit' => $limit,
            'offset' => $offset,
            'items' => array_slice($matched, $offset, $limit),
        ];
    }

    /** @param array<string, mixed> $args */
    private function get(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];
        $task = BoardQuery::task($board, self::ref($args, 'task'));
        $card = BoardQuery::describeTask($board, $task, true);
        $card['inSelections'] = array_values(array_map(
            fn (array $selection) => (string) ($selection['name'] ?? ''),
            array_filter($board['selections'] ?? [], fn (array $selection) => in_array(
                (string) ($task['id'] ?? ''),
                array_map('strval', $selection['taskIds'] ?? []),
                true,
            )),
        ));

        return ['task' => $card];
    }

    /** @param array<string, mixed> $args */
    private function create(array $args): array
    {
        $document = $this->document();
        $found = BoardQuery::board($document, self::ref($args, 'board'));
        $board = $found['board'];
        $scope = (string) $board['id'];

        $title = trim(self::ref($args, 'title'));
        $trackRef = self::optString($args, 'track');
        $tracks = array_values(array_filter($board['tracks'] ?? [], fn (array $track) => empty($track['archived']) && empty($track['separator'])));
        if ($trackRef !== null) {
            $track = BoardQuery::column($board, 'track', $trackRef);
            if (! empty($track['archived']) || ! empty($track['separator'])) {
                throw new McpToolException('track_not_found', 'Target track is archived or a separator');
            }
            $trackId = (string) ($track['id'] ?? '');
        } elseif (count($tracks) === 1 && $tracks[0]['id'] === 'default') {
            $trackId = 'default';
        } elseif ($tracks !== []) {
            throw new McpToolException('invalid_argument', 'track is required');
        } else {
            $trackId = in_array('default', array_column($board['tracks'], 'id'), true) ? (string) Str::uuid() : 'default';
        }

        $tags = self::stringList($args, 'tags') ?? [];
        $assignees = self::stringList($args, 'assignees') ?? [];
        $assignees = array_map(fn (string $ref) => (string) BoardQuery::column($board, 'assignee', $ref)['id'], $assignees);

        $task = array_filter([
            'id' => self::optString($args, 'id') ?? (string) Str::uuid(),
            'title' => $title,
            'description' => (string) ($args['description'] ?? ''),
            'status' => self::optString($args, 'status') ?? 'Open',
            'createdAt' => self::createdAt($args),
            'trackId' => $trackId,
            'type' => self::optString($args, 'type'),
            'priority' => self::optString($args, 'priority'),
            'assignees' => $assignees === [] ? null : $assignees,
            'tags' => $tags === [] ? null : self::normalizeTags($tags),
        ], fn ($value) => $value !== null);

        [$unused, $tasksOrder] = $this->placeTask($board, $task, 'track', $trackId, self::optString($args, 'position') ?? 'start', self::optString($args, 'after_task'));

        // Сироты значений недопустимы (как во фронт-командах): теги и тип
        // получают сущности в той же операции.
        $typeName = $task['type'] ?? null;
        $entityPatch = array_merge(
            $this->missingTagEntities($board, self::normalizeTags($tags)),
            $this->missingTypeEntities($board, $typeName !== null && $typeName !== '' ? [(string) $typeName] : []),
        );
        $patch = new SyncPatch;
        foreach ($entityPatch as [$kind, $entity]) {
            $patch->upsert($scope, $kind, (string) $entity['id'], $entity);
        }
        if (! $tracks) {
            $patch->upsert($scope, 'track', $trackId, ['id' => $trackId, 'name' => 'Задачи']);
        }
        $patch->upsert($scope, 'task', (string) $task['id'], $task);
        $patch->order($scope, 'tasks', $tasksOrder);

        $selection = self::optString($args, 'selection');
        if ($selection !== null) {
            $target = BoardQuery::selection($board, $selection);
            $ids = array_map('strval', $target['taskIds'] ?? []);
            $ids[] = (string) $task['id'];
            $patch->order($scope, 'selectionTaskIds', $ids, (string) $target['id']);
        }

        return $this->finish($this->commit($patch->toArray(), $args), $scope, (string) $task['id']);
    }

    /** @param array<string, mixed> $args */
    private function update(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];
        $scope = (string) $board['id'];
        $current = BoardQuery::task($board, self::ref($args, 'task'));
        $fields = [];

        if (self::optString($args, 'title') !== null) {
            $fields['title'] = trim((string) $args['title']);
        }
        if (self::optString($args, 'description') !== null) {
            $fields['description'] = trim((string) $args['description']);
        }
        if (self::optString($args, 'status') !== null) {
            $fields['status'] = (string) $args['status'];
        }
        if (array_key_exists('priority', $args)) {
            $fields['priority'] = self::optString($args, 'priority');
        }
        if (array_key_exists('type', $args)) {
            $fields['type'] = self::optString($args, 'type');
        }
        if (self::stringList($args, 'tags') !== null) {
            $tags = self::normalizeTags(self::stringList($args, 'tags'));
            $fields['tags'] = $tags === [] ? null : $tags;
        }
        if (self::stringList($args, 'assignees') !== null) {
            $refs = self::stringList($args, 'assignees');
            $ids = array_map(fn (string $ref) => (string) BoardQuery::column($board, 'assignee', $ref)['id'], $refs);
            $fields['assignees'] = $ids === [] ? null : $ids;
        }

        $placementNeeded = false;
        $trackId = (string) ($current['trackId'] ?? '');
        $position = self::optString($args, 'position');
        $trackRef = self::optString($args, 'track');
        $entityPatch = [];
        if ($trackRef !== null) {
            $track = BoardQuery::column($board, 'track', $trackRef);
            if (! empty($track['archived']) || ! empty($track['separator'])) {
                throw new McpToolException('track_not_found', 'Target track is archived or a separator');
            }
            $newTrackId = (string) ($track['id'] ?? '');
            if ($newTrackId !== $trackId) {
                $fields['trackId'] = $newTrackId;
                $trackId = $newTrackId;
                $placementNeeded = true;
                $position ??= 'start';
                // Автоматика: перенос в трек с completeOnMove закрывает задачу.
                if (! empty($track['completeOnMove']) && ($current['status'] ?? 'Open') !== 'Closed') {
                    $fields['status'] = 'Closed';
                }
            }
        }
        if ($position !== null) {
            $placementNeeded = true;
        }

        if (($fields['type'] ?? null) !== null || ! empty($fields['tags'])) {
            $entityPatch = array_merge(
                $this->missingTagEntities($board, $fields['tags'] ?? []),
                $this->missingTypeEntities($board, isset($fields['type']) ? [(string) $fields['type']] : []),
            );
        }

        $patch = new SyncPatch;
        foreach ($entityPatch as [$kind, $entity]) {
            $patch->upsert($scope, $kind, (string) $entity['id'], $entity);
        }
        $patch->upsert($scope, 'task', (string) ($current['id'] ?? ''), $fields);
        if ($placementNeeded) {
            [$unused, $tasksOrder] = $this->placeTask(
                $board,
                array_merge($current, $fields),
                'track',
                $trackId,
                $position ?? 'start',
                self::optString($args, 'after_task'),
            );
            $patch->order($scope, 'tasks', $tasksOrder);
        }

        return $this->finish($this->commit($patch->toArray(), $args), $scope, (string) ($current['id'] ?? ''));
    }

    /** @param array<string, mixed> $args */
    private function appendDescription(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];
        $scope = (string) $board['id'];
        $current = BoardQuery::task($board, self::ref($args, 'task'));
        $text = trim((string) ($args['text'] ?? ''));
        if ($text === '') {
            throw new McpToolException('invalid_argument', 'text is required');
        }
        $existing = trim((string) ($current['description'] ?? ''));
        $description = $existing === '' ? $text : $existing."\n\n".$text;

        $patch = (new SyncPatch)->upsert($scope, 'task', (string) $current['id'], ['description' => $description]);

        return $this->finish($this->commit($patch->toArray(), $args), $scope, (string) $current['id']);
    }

    /** @param array<string, mixed> $args */
    private function move(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];
        $scope = (string) $board['id'];
        $current = BoardQuery::task($board, self::ref($args, 'task'));
        $fields = [];
        $automation = false;

        $trackRef = self::optString($args, 'track');
        $tasks = $board['tasks'] ?? [];
        $placementDone = false;
        if ($trackRef !== null) {
            $track = BoardQuery::column($board, 'track', $trackRef);
            if (! empty($track['archived']) || ! empty($track['separator'])) {
                throw new McpToolException('track_not_found', 'Target track is archived or a separator');
            }
            $newTrackId = (string) ($track['id'] ?? '');
            if ($newTrackId !== (string) ($current['trackId'] ?? '')) {
                $fields['trackId'] = $newTrackId;
                if (! empty($track['completeOnMove']) && ($current['status'] ?? 'Open') !== 'Closed') {
                    $fields['status'] = 'Closed';
                }
                [$tasks, $placementDone] = $this->relocate($tasks, array_merge($current, $fields), 'track', $newTrackId, self::optString($args, 'position') ?? 'start', self::optString($args, 'after_task'));
            }
        }

        $tag = self::optString($args, 'tag');
        if ($tag !== null) {
            $column = BoardQuery::column($board, 'tag', $tag);
            $fields['tags'] = $this->addTag($current, (string) ($column['name'] ?? $tag), $fields);
            $automation = $this->completeOnAdd($board, 'tag', (string) ($column['name'] ?? $tag), $current, $fields);
        }
        if (self::optString($args, 'type') !== null) {
            $column = BoardQuery::column($board, 'type', (string) $args['type']);
            $fields['type'] = (string) ($column['name'] ?? $args['type']);
            if ($this->completeOnAdd($board, 'type', (string) $fields['type'], $current, $fields)) {
                $automation = true;
            }
        }
        $assignee = self::optString($args, 'assignee');
        if ($assignee !== null) {
            $column = BoardQuery::column($board, 'assignee', $assignee);
            $ids = array_map('strval', $current['assignees'] ?? []);
            if (! in_array((string) $column['id'], $ids, true)) {
                $ids[] = (string) $column['id'];
                $fields['assignees'] = $ids;
            }
        }

        if ($fields === [] && ! isset($args['position'])) {
            return ['changed' => false, 'revision' => null, 'dryRun' => self::dryRun($args), 'task' => BoardQuery::describeTask($board, $current, true)];
        }

        $patch = new SyncPatch;
        $patch->upsert($scope, 'task', (string) $current['id'], $fields);
        // Позиционирование — только при смене трека или явном position:
        // добавление значения (тег/исполнитель) позицию не меняет.
        if (! $placementDone && ($trackRef !== null || self::optString($args, 'position') !== null)) {
            [$tasks] = $this->relocate($tasks, array_merge($current, $fields), 'track', (string) ($fields['trackId'] ?? $current['trackId'] ?? ''), self::optString($args, 'position') ?? 'start', self::optString($args, 'after_task'));
        }
        $patch->order($scope, 'tasks', array_map(fn (array $task) => (string) $task['id'], $tasks));

        return $this->finish($this->commit($patch->toArray(), $args), $scope, (string) $current['id']);
    }

    /** @param array<string, mixed> $args */
    private function duplicate(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];
        $scope = (string) $board['id'];
        $source = BoardQuery::task($board, self::ref($args, 'task'));
        $mark = self::bool($args, 'mark_copy') ?? true;

        $clone = $source;
        unset($clone['key'], $clone['archived']);
        $clone['id'] = self::optString($args, 'id') ?? (string) Str::uuid();
        $clone['title'] = (string) ($source['title'] ?? '').($mark ? ' (копия)' : '');
        if (($source['archived'] ?? false) === true) {
            $clone['archived'] = true;
        }

        $position = self::optString($args, 'position') ?? 'after';
        $anchor = $position === 'after' ? (self::optString($args, 'after_task') ?? (string) $source['id']) : self::optString($args, 'after_task');
        [$tasks] = $this->relocate($board['tasks'] ?? [], $clone, 'track', (string) ($source['trackId'] ?? ''), $position, $anchor);

        $patch = (new SyncPatch)
            ->upsert($scope, 'task', (string) $clone['id'], $clone)
            ->order($scope, 'tasks', array_map(fn (array $task) => (string) $task['id'], $tasks));

        return $this->finish($this->commit($patch->toArray(), $args), $scope, (string) $clone['id']);
    }

    /** @param array<string, mixed> $args */
    private function merge(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];
        $scope = (string) $board['id'];
        $source = BoardQuery::task($board, self::ref($args, 'source'));
        $target = BoardQuery::task($board, self::ref($args, 'target'));
        if ((string) $source['id'] === (string) $target['id']) {
            throw new McpToolException('invalid_argument', 'source and target must differ');
        }
        if (! empty($source['archived']) || ! empty($target['archived'])) {
            throw new McpToolException('invalid_argument', 'archived tasks cannot be merged');
        }

        $assignees = array_values(array_unique(array_merge(
            array_map('strval', $target['assignees'] ?? []),
            array_map('strval', $source['assignees'] ?? []),
        )));
        $weights = ['minor', 'normal', 'major'];
        $priority = $weights[max(
            array_search((string) ($target['priority'] ?? 'normal'), $weights, true),
            array_search((string) ($source['priority'] ?? 'normal'), $weights, true),
        )];
        $titles = [trim((string) ($target['title'] ?? '')), trim((string) ($source['title'] ?? ''))];
        $descriptions = array_values(array_filter([
            trim((string) ($target['description'] ?? '')),
            trim((string) ($source['description'] ?? '')),
        ], fn (string $text) => $text !== ''));

        $fields = [
            'title' => implode(' / ', $titles),
            'description' => implode("\n\n———\n\n", $descriptions),
            'priority' => $priority,
            'tags' => $this->normalizeTags(array_merge($target['tags'] ?? [], $source['tags'] ?? [])),
        ];
        $fields['assignees'] = $assignees === [] ? null : $assignees;
        if ($fields['tags'] === []) {
            $fields['tags'] = null;
        }

        $entityPatch = $this->missingTagEntities($board, $fields['tags'] ?? []);
        $patch = new SyncPatch;
        foreach ($entityPatch as [$kind, $entity]) {
            $patch->upsert($scope, $kind, (string) $entity['id'], $entity);
        }
        $patch->upsert($scope, 'task', (string) $target['id'], $fields);
        $patch->delete($scope, 'task', (string) $source['id']);
        $patch->order($scope, 'tasks', array_map(
            fn (array $task) => (string) $task['id'],
            array_filter($board['tasks'] ?? [], fn (array $task) => (string) $task['id'] !== (string) $source['id']),
        ));
        BoardQuery::pruneSelections($patch, $scope, $board, [(string) $source['id']]);

        return $this->finish($this->commit($patch->toArray(), $args), $scope, (string) $target['id']);
    }

    /** @param array<string, mixed> $args */
    private function archive(array $args): array
    {
        $document = $this->document();
        $board = BoardQuery::board($document, self::ref($args, 'board'))['board'];
        $scope = (string) $board['id'];
        $task = BoardQuery::task($board, self::ref($args, 'task'));
        $patch = (new SyncPatch)->upsert($scope, 'task', (string) $task['id'], ['archived' => true]);

        return $this->finish($this->commit($patch->toArray(), $args), $scope, (string) $task['id']);
    }

    // ---- общие помощники задач ----

    /**
     * Поставить новую/перемещаемую задачу в порядок документа относительно
     * секции трека. Возвращает [доп.сущности, новый порядок задач].
     *
     * @param  array<int, mixed>  $tasks
     * @return array{0: array<int, array{0: string, 1: array<string, mixed>}>, 1: array<int, string>}
     */
    private function placeTask(array $board, array $task, string $cut, ?string $value, string $position, ?string $anchor): array
    {
        [$tasks] = $this->relocate($board['tasks'] ?? [], $task, $cut, $value, $position, $anchor);

        return [[], array_map(fn (array $item) => (string) $item['id'], $tasks)];
    }

    /**
     * @param  array<int, mixed>  $tasks
     * @return array{0: array<int, mixed>, 1: bool}
     */
    private function relocate(array $tasks, array $task, string $cut, ?string $value, string $position, ?string $anchor): array
    {
        $id = (string) $task['id'];
        $rest = array_values(array_filter($tasks, fn (array $item) => (string) $item['id'] !== $id));
        $members = EntityRules::memberIndexes($rest, $cut, $value);
        $anchorIndex = null;
        if ($position === 'after' && $anchor !== null) {
            $anchor = BoardQuery::task(['tasks' => $rest], $anchor)['id'];
            foreach ($rest as $index => $item) {
                if ((string) $item['id'] === $anchor) {
                    $anchorIndex = $index;
                    break;
                }
            }
        }
        if ($position === 'after' && ! in_array($anchorIndex, $members, true)) {
            throw new McpToolException('invalid_argument', 'Anchor must belong to target column');
        }
        $result = EntityRules::insertAt($rest, $task, $members, $position, $anchorIndex);

        return [$result, true];
    }

    /** createdAt из аргументов или «сейчас»; формат ISO. */
    private static function createdAt(array $args): string
    {
        $value = self::optString($args, 'created_at');
        if ($value === null) {
            return now()->startOfSecond()->toISOString();
        }
        if (! preg_match('/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)?)?$/D', $value)
            || ! checkdate((int) substr($value, 5, 2), (int) substr($value, 8, 2), (int) substr($value, 0, 4))
            || strtotime($value) === false) {
            throw new McpToolException('invalid_argument', 'created_at must be an ISO date string');
        }

        return Carbon::parse($value)->utc()->startOfSecond()->toISOString();
    }

    /**
     * @param  array<int, string>  $names
     * @return array<int, string>
     */
    private function normalizeTags(array $names): array
    {
        $result = [];
        $seen = [];
        foreach ($names as $name) {
            $trimmed = trim((string) $name);
            if ($trimmed === '' || isset($seen[$trimmed])) {
                continue;
            }
            $seen[$trimmed] = true;
            $result[] = $trimmed;
        }

        return $result;
    }

    /**
     * @param  array<int, string>  $names
     * @return array<int, array{0: string, 1: array<string, mixed>}>
     */
    private function missingTagEntities(array $board, array $names): array
    {
        $known = [];
        foreach ($board['tags'] ?? [] as $tag) {
            if (empty($tag['archived']) && empty($tag['separator'])) {
                $known[mb_strtolower((string) $tag['name'])] = true;
            }
        }
        $created = [];
        foreach ($names as $name) {
            $folded = mb_strtolower((string) $name);
            if (! isset($known[$folded])) {
                $known[$folded] = true;
                $created[] = ['tag', ['id' => (string) Str::uuid(), 'name' => (string) $name]];
            }
        }

        return $created;
    }

    /**
     * @param  array<int, string>  $names
     * @return array<int, array{0: string, 1: array<string, mixed>}>
     */
    private function missingTypeEntities(array $board, array $names): array
    {
        $known = [];
        foreach ($board['types'] ?? [] as $type) {
            if (empty($type['archived']) && empty($type['separator'])) {
                $known[mb_strtolower((string) $type['name'])] = true;
            }
        }
        $created = [];
        foreach ($names as $name) {
            if ($name === '') {
                continue;
            }
            $folded = mb_strtolower((string) $name);
            if (! isset($known[$folded])) {
                $known[$folded] = true;
                $created[] = ['type', ['id' => (string) Str::uuid(), 'name' => (string) $name]];
            }
        }

        return $created;
    }

    /** Автозавершение при добавлении значения (completeOnAdd). */
    private function completeOnAdd(array $board, string $cut, string $value, array $current, array &$fields): bool
    {
        $column = null;
        foreach (BoardQuery::columns($board, $cut) as $item) {
            $name = (string) ($item['name'] ?? '');
            if (mb_strtolower($name) === mb_strtolower($value)) {
                $column = $item;
                break;
            }
        }
        if ($column === null || empty($column['completeOnAdd']) || ($current['status'] ?? 'Open') === 'Closed') {
            return false;
        }
        $had = $cut === 'tag'
            ? in_array($value, array_map('strval', $current['tags'] ?? []), true)
            : (string) ($current['type'] ?? '') === $value;
        if ($had) {
            return false;
        }
        $fields['status'] = 'Closed';

        return true;
    }

    /**
     * @param  array<int, string>  $tags
     */
    private function addTag(array $current, string $name, array $fields): array
    {
        $tags = array_map('strval', $fields['tags'] ?? $current['tags'] ?? []);
        foreach ($tags as $tag) {
            if (mb_strtolower($tag) === mb_strtolower($name)) {
                return $tags;
            }
        }
        $tags[] = $name;

        return $tags;
    }

    /**
     * Форма ответа: задача после операции + ревизия журнала.
     *
     * @param  array{changed: bool, revision: int|null, dryRun: bool, document: array<string, mixed>}  $result
     * @return array<string, mixed>
     */
    private function finish(array $result, string $scope, string $taskId): array
    {
        $board = null;
        foreach ($result['document']['boards'] ?? [] as $item) {
            if ((string) ($item['id'] ?? '') === $scope) {
                $board = $item;
                break;
            }
        }
        $task = null;
        foreach ($board['tasks'] ?? [] as $item) {
            if ((string) ($item['id'] ?? '') === $taskId) {
                $task = $item;
                break;
            }
        }

        return [
            'changed' => $result['changed'],
            'dryRun' => $result['dryRun'],
            'revision' => $result['revision'],
            'task' => $task === null ? null : BoardQuery::describeTask($board, $task, true),
        ];
    }
}
