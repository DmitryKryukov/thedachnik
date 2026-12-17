<?php

namespace App\Services\Mcp;

/**
 * Сборщик патча doc.patch (upserts → deletes → orders; поле LWW, порядки
 * списков целыми). Мутабилен намеренно: одна операция пользователя
 * собирается цепочкой вызовов и коммитится одним патчем.
 */
class SyncPatch
{
    /** @var array<string, mixed> */
    private array $patch = ['upserts' => [], 'deletes' => [], 'orders' => []];

    /** @param array<string, mixed> $fields */
    public function upsert(string $scope, string $kind, string $id, array $fields): self
    {
        $this->patch['upserts'][] = ['scope' => $scope, 'kind' => $kind, 'id' => $id, 'fields' => $fields];

        return $this;
    }

    public function delete(string $scope, string $kind, string $id): self
    {
        $this->patch['deletes'][] = ['scope' => $scope, 'kind' => $kind, 'id' => $id];

        return $this;
    }

    /**
     * Порядок списка: ids — ПОЛНЫЙ список (LWW целиком).
     *
     * @param  array<int, string>  $ids
     */
    public function order(string $scope, string $list, array $ids, ?string $id = null): self
    {
        $entry = ['scope' => $scope, 'list' => $list, 'ids' => array_values($ids)];
        if ($id !== null) {
            $entry['id'] = $id;
        }
        $this->patch['orders'][] = $entry;

        return $this;
    }

    /** @return array<string, mixed> */
    public function toArray(): array
    {
        return $this->patch;
    }
}
