<?php

namespace App\Services\Mcp;

/**
 * Навигация и представления документа реестра для MCP-инструментов: резолюция
 * ссылок (id / deep-link key / имя), фильтры секций, форма карточки задачи.
 * Секция «Без …» во всех разрезах обозначается литералом "@none".
 */
class BoardQuery
{
    public const NONE = '@none';

    private const CUT_COLLECTIONS = [
        'track' => 'tracks',
        'tag' => 'tags',
        'type' => 'types',
        'assignee' => 'assignees',
    ];

    /** Доска по id, ключу (`DIZ-2`) или коду (`DIZ`). @return array{index: int, board: array<string, mixed>} */
    public static function board(array $document, string $ref): array
    {
        $folded = mb_strtolower(trim($ref));
        foreach ($document['boards'] ?? [] as $index => $board) {
            foreach (['id', 'key', 'code'] as $field) {
                if (isset($board[$field]) && mb_strtolower((string) $board[$field]) === $folded) {
                    return ['index' => $index, 'board' => $board];
                }
            }
        }
        throw new McpToolException('board_not_found', "Board $ref not found");
    }

    /** Задача по id или ключу (`DIZ-354`). */
    public static function task(array $board, string $ref): array
    {
        $folded = mb_strtolower(trim($ref));
        foreach ($board['tasks'] ?? [] as $task) {
            if (isset($task['key']) && mb_strtolower((string) $task['key']) === $folded) {
                return $task;
            }
        }
        foreach ($board['tasks'] ?? [] as $task) {
            if (isset($task['id']) && mb_strtolower((string) $task['id']) === $folded) {
                return $task;
            }
        }
        throw new McpToolException('task_not_found', "Task $ref not found");
    }

    /** Колонка разреза по id или имени (сепараторы с одинаковыми именами различаются по id). */
    public static function column(array $board, string $cut, string $ref): array
    {
        $items = self::columns($board, $cut);
        $folded = mb_strtolower(trim($ref));
        if (in_array($cut, ['tag', 'type'], true)) {
            foreach ($items as $item) {
                if (empty($item['separator']) && mb_strtolower($item['name']) === $folded) {
                    return $item;
                }
            }
        }
        foreach ($items as $item) {
            if (isset($item['id']) && mb_strtolower((string) $item['id']) === $folded) {
                return $item;
            }
        }
        foreach ($items as $item) {
            if (isset($item['name']) && mb_strtolower((string) $item['name']) === $folded) {
                return $item;
            }
        }
        throw new McpToolException('column_not_found', "$cut column $ref not found");
    }

    public static function selection(array $board, string $ref): array
    {
        $folded = mb_strtolower(trim($ref));
        foreach ($board['selections'] ?? [] as $selection) {
            if (mb_strtolower((string) ($selection['id'] ?? '')) === $folded
                || mb_strtolower((string) ($selection['name'] ?? '')) === $folded) {
                return $selection;
            }
        }
        throw new McpToolException('selection_not_found', "Selection $ref not found");
    }

    /**
     * @return array<int, mixed>
     */
    public static function columns(array $board, string $cut): array
    {
        $collection = self::CUT_COLLECTIONS[$cut] ?? null;
        if ($collection === null) {
            throw new McpToolException('invalid_argument', 'cut must be one of: track, tag, type, assignee');
        }

        return $board[$collection] ?? [];
    }

    /** Значение колонки в поле задачи (null — «Без …»). */
    public static function columnValue(array $column, string $cut): ?string
    {
        if ($cut === 'track') {
            return (string) ($column['id'] ?? '');
        }
        if ($cut === 'assignee') {
            return (string) ($column['id'] ?? '');
        }

        return (string) ($column['name'] ?? '');
    }

    /** Секция-коллекция: имя поля в задаче для разреза. */
    public static function cutField(string $cut): string
    {
        return match ($cut) {
            'track' => 'trackId',
            'tag' => 'tags',
            'type' => 'type',
            'assignee' => 'assignees',
            default => throw new McpToolException('invalid_argument', 'cut must be one of: track, tag, type, assignee'),
        };
    }

    /** Совпадение задачи с секцией (порт matchesCut; null — секция «Без …»). */
    public static function inSection(array $task, string $cut, ?string $value): bool
    {
        if ($value === null) {
            return match ($cut) {
                // «Без трека» — реальное состояние досок без треков: фронт-кодек
                // хранит его литералом 'default' (см. DEFAULT_TRACK_ID). Задачи
                // с пустым/default-треком живут в секции «Без …».
                'track' => in_array((string) ($task['trackId'] ?? ''), ['', 'default'], true),
                'type' => ($task['type'] ?? null) === null,
                'tag' => ($task['tags'] ?? []) === [],
                'assignee' => ($task['assignees'] ?? []) === [],
                default => false,
            };
        }
        if ($cut === 'track') {
            return (string) ($task['trackId'] ?? '') === $value;
        }
        if ($cut === 'type') {
            return isset($task['type']) && mb_strtolower((string) $task['type']) === mb_strtolower($value);
        }
        if ($cut === 'tag') {
            foreach ($task['tags'] ?? [] as $tag) {
                if (mb_strtolower((string) $tag) === mb_strtolower($value)) {
                    return true;
                }
            }

            return false;
        }
        foreach ($task['assignees'] ?? [] as $id) {
            if ((string) $id === $value) {
                return true;
            }
        }

        return false;
    }

    /** Задачи секции: неархивированные в порядке документа. */
    public static function sectionTasks(array $board, string $cut, ?string $value): array
    {
        return array_values(array_filter(
            $board['tasks'] ?? [],
            fn (array $task) => empty($task['archived']) && self::inSection($task, $cut, $value),
        ));
    }

    /** id → имя исполнителя (для поиска и карточек). */
    public static function assigneeNames(array $board): array
    {
        $names = [];
        foreach ($board['assignees'] ?? [] as $assignee) {
            $names[(string) ($assignee['id'] ?? '')] = (string) ($assignee['name'] ?? '');
        }

        return $names;
    }

    /** Короткая или полная карточка задачи. */
    public static function describeTask(array $board, array $task, bool $full): array
    {
        $names = self::assigneeNames($board);
        $assignees = [];
        foreach ($task['assignees'] ?? [] as $id) {
            $assignees[] = ['id' => (string) $id, 'name' => $names[(string) $id] ?? null];
        }
        $card = [
            'id' => (string) ($task['id'] ?? ''),
            'key' => $task['key'] ?? null,
            'title' => (string) ($task['title'] ?? ''),
            'status' => (string) ($task['status'] ?? 'Open'),
            'trackId' => (string) ($task['trackId'] ?? ''),
            'type' => $task['type'] ?? null,
            'priority' => $task['priority'] ?? null,
            'tags' => array_values($task['tags'] ?? []),
            'assignees' => $assignees,
            'archived' => (bool) ($task['archived'] ?? false),
        ];
        if ($full) {
            $card['description'] = (string) ($task['description'] ?? '');
            $card['createdAt'] = $task['createdAt'] ?? null;
        } else {
            $card = array_filter($card, fn ($value) => $value !== null);
        }

        return $card;
    }

    /** Сжатая карточка колонки: имя, значения, счётчики секции. */
    public static function describeColumn(array $board, string $cut, array $column): array
    {
        $value = self::columnValue($column, $cut);
        $tasks = array_filter($board['tasks'] ?? [], fn (array $task) => empty($task['archived']) && self::inSection($task, $cut, $value));
        $open = count(array_filter($tasks, fn (array $task) => ($task['status'] ?? 'Open') === 'Open' && empty($task['archived'])));

        return array_filter([
            'id' => $column['id'] ?? null,
            'name' => (string) ($column['name'] ?? ''),
            'color' => $column['color'] ?? null,
            'icon' => $column['icon'] ?? null,
            'separator' => (bool) ($column['separator'] ?? false),
            'archived' => (bool) ($column['archived'] ?? false),
            // Флаги автоматики — только включённые: агент видит поведение
            // колонки в сводке (та же форма, что в документе).
            'excludedFromCuts' => ($column['excludedFromCuts'] ?? false) ?: null,
            'completeOnMove' => ($column['completeOnMove'] ?? false) ?: null,
            'completeOnAdd' => ($column['completeOnAdd'] ?? false) ?: null,
            'tasks' => count($tasks),
            'open' => $open,
        ], fn ($value) => $value !== null);
    }

    /**
     * Порядок: сортировка секции (одноразовая, как sortTrack/sortSection).
     *
     * @param  array<int, array<string, mixed>>  $tasks
     * @return array<int, array<string, mixed>>
     */
    public static function sortTasks(array $tasks, string $sort): array
    {
        $sorted = $tasks;
        usort($sorted, function (array $a, array $b) use ($sort): int {
            return match ($sort) {
                'new' => self::dateValue($b['createdAt'] ?? null) <=> self::dateValue($a['createdAt'] ?? null),
                'old' => self::dateValue($a['createdAt'] ?? null) <=> self::dateValue($b['createdAt'] ?? null),
                'alpha' => self::compareText((string) ($a['title'] ?? ''), (string) ($b['title'] ?? '')),
                // Семантика продукта: первый исполнитель — это id сущности.
                'assignee' => self::compareText(
                    (string) (($a['assignees'] ?? [])[0] ?? ''),
                    (string) (($b['assignees'] ?? [])[0] ?? ''),
                ),
                default => throw new McpToolException('invalid_argument', 'sort must be one of: new, old, alpha, assignee'),
            };
        });

        return $sorted;
    }

    /**
     * Фильтр задач разрезов/статуса/выборки/поиска — общий для task_list и
     * task_aggregate. $sections — пары [cut => значение|null («Без …»)],
     * $labelSets — наборы ярлыков для поиска (ru/en), работает любой из них.
     *
     * @param  array<string, string|null>  $sections
     * @param  array<int, array<string, string>>  $labelSets
     * @return array<int, array<string, mixed>>
     */
    public static function filterTasks(array $board, ?string $status, bool $archivedOnly, array $sections, ?array $selectionIds, ?string $query, array $labelSets): array
    {
        $names = self::assigneeNames($board);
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
            foreach ($sections as $cut => $value) {
                if (! self::inSection($task, $cut, $value)) {
                    $inSections = false;
                    break;
                }
            }
            if (! $inSections) {
                continue;
            }
            if ($query !== null && $query !== '') {
                $hit = false;
                foreach ($labelSets as $labels) {
                    if (TaskSearch::matches($task, $query, $labels, $names)) {
                        $hit = true;
                        break;
                    }
                }
                if (! $hit) {
                    continue;
                }
            }
            $matched[] = $task;
        }

        return $matched;
    }

    /**
     * Чистка выборок после удаления задач: выписываем удалённые id из
     * членства (инвариант «доска не оставляет сирот», порт pruneSelections).
     *
     * @param  array<int, string>  $removedIds
     */
    public static function pruneSelections(SyncPatch $patch, string $scope, array $board, array $removedIds): void
    {
        foreach ($board['selections'] ?? [] as $selection) {
            $ids = array_map('strval', $selection['taskIds'] ?? []);
            $kept = array_values(array_filter($ids, fn (string $id) => ! in_array($id, $removedIds, true)));
            if (count($kept) !== count($ids)) {
                $patch->order($scope, 'selectionTaskIds', $kept, (string) ($selection['id'] ?? ''));
            }
        }
    }

    private static function dateValue(?string $createdAt): int
    {
        $time = $createdAt !== null ? strtotime($createdAt) : false;

        return $time === false ? 0 : $time;
    }

    private static function compareText(string $a, string $b): int
    {
        return self::naturalCompare(mb_strtolower($a), mb_strtolower($b));
    }

    /** Порядок UTF-8 по кодовым точкам (для кириллицы = алфавитный, как localeCompare 'ru' в продукте). */
    private static function naturalCompare(string $a, string $b): int
    {
        return strcmp($a, $b);
    }
}
