<?php

namespace App\Services\Board;

use App\Models\User;
use Closure;
use Illuminate\Support\Facades\DB;

class BoardOpsService
{
    private const SYNC_RETENTION_ROWS = 500;

    public function __construct(private readonly BoardSerializer $serializer) {}

    /** Все источники записи начинают с блокировки владельца и свежего счётчика. */
    public function mutate(User $owner, Closure $write): array
    {
        return DB::transaction(function () use ($owner, $write): array {
            // SQLite DEFERRED не поддерживает FOR UPDATE. Берём write lock до первого чтения.
            if (DB::connection()->getDriverName() === 'sqlite') {
                DB::table('users')->where('id', $owner->id)->update(['sync_revision' => DB::raw('sync_revision')]);
            }
            $user = User::whereKey($owner->id)->lockForUpdate()->firstOrFail();

            return $write($user);
        }, 3);
    }

    public function snapshot(User $owner): array
    {
        return DB::transaction(fn (): array => $this->withRevision($owner->fresh()));
    }

    private function withRevision(User $user): array
    {
        return $this->serializer->document($user) + ['rev' => (int) $user->sync_revision];
    }

    public function replace(User $owner, array $document): array
    {
        return $this->mutate($owner, function (User $user) use ($document): array {
            $this->serializer->replace($user, $document);
            DB::table('board_ops')->where('user_id', $user->id)->delete();
            $user->sync_revision++;
            $user->save();

            return $this->withRevision($user);
        });
    }

    public function changes(User $owner, int $since): array
    {
        return DB::transaction(fn (): array => $this->delta($owner->fresh(), $since));
    }

    /** Возвращаем непрерывный диапазон либо авторитетный документ. */
    private function delta(User $user, int $since, ?array $document = null): array
    {
        $revision = (int) $user->sync_revision;
        if ($since === $revision) {
            return ['revision' => $revision, 'ops' => []];
        }
        if ($since < $revision && $revision - $since <= self::SYNC_RETENTION_ROWS) {
            $rows = DB::table('board_ops')->where('user_id', $user->id)
                ->whereBetween('revision', [$since + 1, $revision])->orderBy('revision')->pluck('operation');
            if ($rows->count() === $revision - $since) {
                return ['revision' => $revision, 'ops' => $rows->map(function (string $json): array {
                    $op = json_decode($json, true, 512, JSON_THROW_ON_ERROR);
                    foreach ($op['patch']['orders'] ?? [] as $i => $order) {
                        $op['patch']['orders'][$i]['ids'] = array_values($order['ids']);
                    }

                    return $op;
                })->all()];
            }
        }

        return ['revision' => $revision, 'full' => true, 'document' => $document ?? $this->serializer->document($user)];
    }

    /** @param array<int,array{id:string,patch:array}> $ops */
    public function append(User $owner, array $ops, ?int $since = null): array
    {
        return $this->mutate($owner, function (User $user) use ($ops, $since): array {
            $known = DB::table('board_ops')->where('user_id', $user->id)
                ->whereIn('operation_id', array_column($ops, 'id'))->pluck('operation_id')->all();
            $pending = array_filter($ops, fn (array $op): bool => ! in_array($op['id'], $known, true));
            if (! $pending) {
                return $this->delta($user, $since ?? (int) $user->sync_revision);
            }
            $before = $document = $this->serializer->document($user);
            foreach ($pending as $op) {
                $document = SyncOps::apply($document, $op['patch']);
            }
            $result = $this->persist($user, $pending, $before, $document);
            if ($since !== null) {
                return $this->delta($user, $since, $result['document']);
            }
            unset($result['document']);

            return $result;
        });
    }

    /** Вызывается только внутри mutate, когда патч вычислен на заблокированном снимке. */
    public function persist(User $user, array $ops, array $before, array $document): array
    {
        if (DB::transactionLevel() < 1) {
            throw new \LogicException('Board write requires a transaction');
        }
        $this->serializer->replace($user, $document, $before);
        $fresh = $this->serializer->document($user);
        $revision = (int) $user->sync_revision;
        $rows = $echoed = [];
        foreach ($ops as $op) {
            $operation = ['v' => 1, 'type' => 'doc.patch', 'id' => $op['id'], 'patch' => SyncOps::enrich($op['patch'], $fresh)];
            $rows[] = ['user_id' => $user->id, 'revision' => ++$revision, 'operation_id' => $op['id'],
                'operation' => json_encode($operation, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR), 'created_at' => now()];
            $echoed[] = $operation;
        }
        foreach (array_chunk($rows, 100) as $chunk) {
            DB::table('board_ops')->insert($chunk);
        }
        $user->sync_revision = $revision;
        $user->save();
        DB::table('board_ops')->where('user_id', $user->id)
            ->where('revision', '<=', $revision - self::SYNC_RETENTION_ROWS)->delete();

        return ['revision' => $revision, 'ops' => $echoed, 'document' => $fresh];
    }
}
