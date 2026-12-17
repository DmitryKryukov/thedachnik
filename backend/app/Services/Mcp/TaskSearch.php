<?php

namespace App\Services\Mcp;

/**
 * Порт языка поиска задач (frontend/src/utils/taskSearch.ts): «+» — И внутри
 * группы, «|» — ИЛИ между группами, подстрока без учёта регистра. Контракт
 * общий с фронтом и проверяется фикстурами tests/fixtures/search.json.
 *
 * Ярлыки полей (без типа, приоритеты) передаются снаружи: в продукте это
 * локализованные строки обоих языков, в контракт-тестах — значения из
 * фикстуры, чтобы обе стороны считали одинаково.
 */
class TaskSearch
{
    /**
     * @param  array<string, mixed>  $task  задача в форме документа (title, description, tags, type, priority, assignees)
     * @param  array<string, string>  $labels  ярлыки: cut.withoutType, priority.minor|normal|major
     * @param  array<string, string>  $assigneeNames  id → имя исполнителя
     */
    public static function matches(array $task, string $query, array $labels, array $assigneeNames = []): bool
    {
        $groups = [];
        foreach (explode('|', $query) as $group) {
            $terms = [];
            foreach (explode('+', $group) as $term) {
                $term = mb_strtolower(trim($term));
                if ($term !== '') {
                    $terms[] = $term;
                }
            }
            if ($terms !== []) {
                $groups[] = $terms;
            }
        }
        if ($groups === []) {
            return true;
        }

        $priority = (string) ($task['priority'] ?? 'normal');
        $names = [];
        foreach (($task['assignees'] ?? []) as $id) {
            $names[] = $assigneeNames[(string) $id] ?? null;
        }
        $parts = array_merge(
            [
                $task['title'] ?? '',
                $task['description'] ?? '',
            ],
            array_values(array_filter($names, fn ($name) => $name !== null && $name !== '')),
            array_map('strval', $task['tags'] ?? []),
            [
                ($task['type'] ?? null) !== null && ($task['type'] ?? '') !== ''
                    ? (string) $task['type']
                    : ($labels['cut.withoutType'] ?? ''),
                $priority,
                $labels["priority.$priority"] ?? '',
            ],
        );
        $haystack = mb_strtolower(implode("\n", array_filter($parts, fn ($part) => $part !== '' && $part !== null)));

        foreach ($groups as $terms) {
            $all = true;
            foreach ($terms as $term) {
                if (! str_contains($haystack, $term)) {
                    $all = false;
                    break;
                }
            }
            if ($all) {
                return true;
            }
        }

        return false;
    }
}
