<?php

namespace App\Services\Board;

/**
 * Полевые операции живой синхронизации (doc.patch): зеркало клиента
 * (frontend/src/utils/syncOps.ts). Контракт общий с фронтендом и проверяется
 * одними фикстурами tests/fixtures/board-ops.json (как таблица транслита).
 *
 * Применение к документу реестра (BoardSerializer::document): порядок внутри
 * patch фиксирован для обеих сторон — upserts → deletes → orders; повторное
 * применение ничего не меняет. Ключи deep links (code/number/key) собственность
 * сервера: из операций они игнорируются, а после replace() дописываются
 * обратно в журнал (enrich) — клиенты получают ключи созданных сущностей.
 */
class SyncOps
{
    private const DROP_FIELDS = ['code', 'number', 'key'];

    /** @param array<string, mixed> $document */
    public static function apply(array $document, array $patch): array
    {
        foreach (($patch['upserts'] ?? []) as $upsert) {
            $document = self::applyUpsert($document, $upsert);
        }
        foreach (($patch['deletes'] ?? []) as $deleted) {
            $document = self::applyDelete($document, $deleted);
        }
        foreach (($patch['orders'] ?? []) as $order) {
            $document = self::applyOrder($document, $order);
        }

        return $document;
    }

    /**
     * Обогатить операцию ключами из финального документа (после replace(),
     * когда сервер назначил ключи созданным строкам): клиенты-приёмники
     * увидят ключи в составе полей и смогут строить deep links.
     *
     * @param  array<string, mixed>  $patch
     * @param  array<string, mixed>  $document
     * @return array<string, mixed>
     */
    public static function enrich(array $patch, array $document): array
    {
        foreach (['upserts', 'deletes'] as $section) {
            foreach (($patch[$section] ?? []) as $index => $entry) {
                $kind = (string) ($entry['kind'] ?? '');
                // Мета доски живёт в scope '' с id самой доски.
                $board = $kind === 'board'
                    ? self::boardOf($document, (string) ($entry['id'] ?? ''))
                    : self::boardOf($document, (string) ($entry['scope'] ?? ''));
                if ($board === null) {
                    continue;
                }
                $entity = self::entityOf($board, $kind, (string) ($entry['id'] ?? ''));
                if ($entity === null) {
                    continue;
                }
                if ($section === 'deletes') {
                    continue;
                }
                foreach (self::keyFields($kind, $entity) as $field => $value) {
                    if ($value === null || array_key_exists($field, $entry['fields'] ?? [])) {
                        continue;
                    }
                    $patch['upserts'][$index]['fields'][$field] = $value;
                }
            }
        }

        return $patch;
    }

    /**
     * @param  array<string, mixed>  $board
     * @return array<string, mixed>|null
     */
    private static function boardOf(array $document, string $scope): ?array
    {
        foreach ($document['boards'] ?? [] as $board) {
            if ((string) ($board['id'] ?? '') === $scope) {
                return $board;
            }
        }

        return null;
    }

    /**
     * @param  array<string, mixed>  $board
     * @return array<string, mixed>|null
     */
    private static function entityOf(array $board, string $kind, string $id): ?array
    {
        if ($kind === 'board') {
            return $board;
        }
        foreach ($board[self::collection($kind)] ?? [] as $entity) {
            $entityId = (string) ($entity['id'] ?? $entity['name'] ?? '');
            if ($entityId === $id) {
                return $entity;
            }
        }

        return null;
    }

    /**
     * @param  array<string, mixed>  $entity
     * @return array<string, int|string|null>
     */
    private static function keyFields(string $kind, array $entity): array
    {
        if ($kind === 'board') {
            return [
                'code' => $entity['code'] ?? null,
                'number' => $entity['number'] ?? null,
                'key' => $entity['key'] ?? null,
            ];
        }
        if ($kind === 'task') {
            return ['key' => $entity['key'] ?? null];
        }

        return [];
    }

    private static function collection(string $kind): string
    {
        return $kind === 'board' ? 'boards' : ($kind === 'selection' ? 'selections' : $kind.'s');
    }

    /**
     * @param  array<string, mixed>  $document
     * @param  array<string, mixed>  $upsert
     */
    private static function applyUpsert(array $document, array $upsert): array
    {
        $scope = (string) ($upsert['scope'] ?? '');
        $kind = (string) ($upsert['kind'] ?? '');
        $id = (string) ($upsert['id'] ?? '');
        $fields = is_array($upsert['fields'] ?? null) ? $upsert['fields'] : [];
        if ($id === '' || $kind === '') {
            return $document;
        }
        if ($scope === '') {
            if ($kind !== 'board') {
                return $document;
            }
            $found = false;
            foreach ($document['boards'] ?? [] as $index => $board) {
                if ((string) ($board['id'] ?? '') !== $id) {
                    continue;
                }
                $document['boards'][$index] = self::mergeFields($board, $fields);
                $found = true;
            }
            if (! $found) {
                $document['boards'][] = self::mergeFields(['id' => $id], $fields);
            }

            return $document;
        }
        foreach ($document['boards'] ?? [] as $index => $board) {
            if ((string) ($board['id'] ?? '') !== $scope) {
                continue;
            }
            $collection = self::collection($kind);
            $items = $board[$collection] ?? [];
            $updated = false;
            foreach ($items as $itemIndex => $item) {
                $entityId = (string) ($item['id'] ?? $item['name'] ?? '');
                if ($entityId !== $id) {
                    continue;
                }
                $items[$itemIndex] = self::mergeFields($item, $fields);
                $updated = true;
            }
            if (! $updated) {
                $items[] = self::mergeFields(['id' => $id], $fields);
            }
            $document['boards'][$index][$collection] = $items;
        }

        return $document;
    }

    /**
     * @param  array<string, mixed>  $entity
     * @param  array<string, mixed>  $fields
     * @return array<string, mixed>
     */
    private static function mergeFields(array $entity, array $fields): array
    {
        foreach ($fields as $field => $value) {
            if ($field === 'id' || in_array($field, self::DROP_FIELDS, true)) {
                continue;
            }
            if ($value === null) {
                unset($entity[$field]);
            } else {
                $entity[$field] = $value;
            }
        }

        return $entity;
    }

    /**
     * @param  array<string, mixed>  $document
     * @param  array<string, mixed>  $deleted
     */
    private static function applyDelete(array $document, array $deleted): array
    {
        $scope = (string) ($deleted['scope'] ?? '');
        $kind = (string) ($deleted['kind'] ?? '');
        $id = (string) ($deleted['id'] ?? '');
        if ($id === '' || $kind === '') {
            return $document;
        }
        if ($scope === '') {
            if ($kind === 'board') {
                $document['boards'] = array_values(array_filter(
                    $document['boards'] ?? [],
                    fn (array $board) => (string) ($board['id'] ?? '') !== $id
                ));
            }

            return $document;
        }
        foreach ($document['boards'] ?? [] as $index => $board) {
            if ((string) ($board['id'] ?? '') !== $scope) {
                continue;
            }
            $collection = self::collection($kind);
            $document['boards'][$index][$collection] = array_values(array_filter(
                $board[$collection] ?? [],
                fn (array $item) => (string) ($item['id'] ?? $item['name'] ?? '') !== $id
            ));
        }

        return $document;
    }

    /**
     * @param  array<string, mixed>  $document
     * @param  array<string, mixed>  $order
     */
    private static function applyOrder(array $document, array $order): array
    {
        $scope = (string) ($order['scope'] ?? '');
        $list = (string) ($order['list'] ?? '');
        $ids = is_array($order['ids'] ?? null) ? array_map('strval', $order['ids']) : [];
        if ($list === '') {
            return $document;
        }
        if ($scope === '') {
            if ($list === 'boards') {
                $document['boards'] = self::reorder($document['boards'] ?? [], $ids);
            }

            return $document;
        }
        foreach ($document['boards'] ?? [] as $index => $board) {
            if ((string) ($board['id'] ?? '') !== $scope) {
                continue;
            }
            if ($list === 'selectionTaskIds') {
                foreach ($board['selections'] ?? [] as $selectionIndex => $selection) {
                    if ((string) ($selection['id'] ?? '') === (string) ($order['id'] ?? '')) {
                        $document['boards'][$index]['selections'][$selectionIndex]['taskIds'] = $ids;
                    }
                }

                continue;
            }
            $document['boards'][$index][$list] = self::reorder($board[$list] ?? [], $ids);
        }

        return $document;
    }

    /**
     * @param  array<int, array<string, mixed>>  $items
     * @param  array<int, string>  $ids
     * @return array<int, array<string, mixed>>
     */
    private static function reorder(array $items, array $ids): array
    {
        $byId = [];
        foreach ($items as $item) {
            $byId[(string) ($item['id'] ?? $item['name'] ?? '')] = $item;
        }
        $result = [];
        foreach ($ids as $id) {
            if (isset($byId[$id])) {
                $result[] = $byId[$id];
                unset($byId[$id]);
            }
        }
        // Параллельно созданные сущности не теряются: дописываются в прежнем
        // относительном порядке после присланных.
        foreach ($items as $item) {
            $id = (string) ($item['id'] ?? $item['name'] ?? '');
            if (isset($byId[$id])) {
                $result[] = $byId[$id];
                unset($byId[$id]);
            }
        }

        return $result;
    }
}
