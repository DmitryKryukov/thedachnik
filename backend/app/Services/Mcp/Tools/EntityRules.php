<?php

namespace App\Services\Mcp\Tools;

use App\Services\Mcp\BoardQuery;
use App\Services\Mcp\McpToolException;

/**
 * Правила сущностей, зеркальные фронтенд-командам (tagCommands/trackCommands):
 * имена-сепараторы, числители уникальности, вставка в активную ленту,
 * гарантия «у значения есть сущность».
 */
class EntityRules
{
    /**
     * Дефис-имя сепаратора: после трима — только дефисы (hyphen-minus,
     * en dash, em dash). Порт isSeparatorName.
     */
    public static function isSeparatorName(string $name): bool
    {
        $trimmed = trim($name);

        return $trimmed !== '' && preg_match('/^[-\x{2013}\x{2014}]+$/u', $trimmed) === 1;
    }

    /**
     * Первое свободное имя (числитель «Имя 2», «Имя 3»…): порт uniqueTagName.
     * Архивные и сепараторы не блокают. Пишется исходное написание.
     *
     * @param  array<int, mixed>  $items
     */
    public static function uniqueName(array $items, string $name): string
    {
        $taken = function (string $candidate) use ($items): bool {
            foreach ($items as $item) {
                if (! empty($item['archived']) || ! empty($item['separator'])) {
                    continue;
                }
                if (mb_strtolower((string) ($item['name'] ?? '')) === mb_strtolower($candidate)) {
                    return true;
                }
            }

            return false;
        };
        if (! $taken($name)) {
            return $name;
        }
        $match = preg_match('/ (\d+)$/u', $name, $parts) === 1;
        $stem = $match ? substr($name, 0, -strlen($parts[0])) : $name;
        $number = max(2, $match ? (int) $parts[1] : 1);
        while ($taken("$stem $number")) {
            $number += 1;
        }

        return "$stem $number";
    }

    /**
     * Вставка элемента в список относительно секции (учитываются только
     * неархивные члены секции); position: start | end | after (+ anchorId).
     *
     * @param  array<int, mixed>  $items
     * @param  array<int, mixed>  $members  индексы членов секции в $items
     * @return array<int, mixed>
     */
    public static function insertAt(array $items, array $item, array $members, string $position, ?int $anchorIndex = null): array
    {
        $index = match ($position) {
            'start' => $members[0] ?? 0,
            'end' => ($members === [] ? count($items) : $members[array_key_last($members)] + 1),
            'after' => $anchorIndex !== null ? $anchorIndex + 1 : ($members === [] ? count($items) : $members[array_key_last($members)] + 1),
            default => throw new McpToolException('invalid_argument', 'position must be one of: start, end, after'),
        };
        $result = $items;
        array_splice($result, max(0, min($index, count($items))), 0, [$item]);

        return $result;
    }

    /**
     * Индексы неархивных членов секции в списке (для вставки и сортировки).
     *
     * @param  array<int, mixed>  $items
     * @return array<int, int>
     */
    public static function memberIndexes(array $items, string $cut, ?string $value, string $path = 'task'): array
    {
        $indexes = [];
        foreach ($items as $index => $item) {
            $matches = $path === 'task'
                ? (empty($item['archived']) && BoardQuery::inSection($item, $cut, $value))
                : (empty($item['archived']) && self::columnIs($item, $cut, $value));
            if ($matches) {
                $indexes[] = $index;
            }
        }

        return $indexes;
    }

    private static function columnIs(array $item, string $cut, ?string $value): bool
    {
        $field = match ($cut) {
            'track', 'assignee' => 'id',
            default => 'name',
        };

        return mb_strtolower((string) ($item[$field] ?? '')) === mb_strtolower((string) $value);
    }
}
