<?php

namespace App\Services\Mcp;

use App\Models\McpToken;
use App\Models\User;
use App\Services\Board\BoardOpsService;
use App\Services\Board\BoardSerializer;
use App\Services\Board\SyncOps;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Снимок живёт только во время одного вызова, включая вычисление патча. */
class BoardWriter
{
    private array $before = [];

    private ?User $owner = null;

    private array $preview = [];

    public function __construct(
        private readonly BoardOpsService $ops,
        private readonly BoardSerializer $serializer,
    ) {}

    public function document(): array
    {
        return $this->before;
    }

    public function execute(McpTool $tool, array $args, McpContext $context): array
    {
        $allowed = $context->token()?->board_ids;
        try {
            if (! $tool->writable) {
                return DB::transaction(function () use ($tool, $args, $context, $allowed): array {
                    $this->before = $this->serializer->document($context->user(), $allowed, $args['board'] ?? null, false);

                    return $this->bounded(($tool->handler)($args));
                });
            }

            $run = fn (User $user): array => $this->write($user, $tool, $args, $context->token());
            if ($args['dry_run'] ?? false) {
                // Согласованное чтение без write lock и UPDATE даже на SQLite.
                return DB::transaction(fn (): array => $run($context->user()->fresh()));
            }

            return $this->ops->mutate($context->user(), $run);
        } finally {
            $this->owner = null;
            $this->before = $this->preview = [];
        }
    }

    private function write(User $user, McpTool $tool, array $args, ?McpToken $token): array
    {
        $this->owner = $user;
        $this->preview = self::emptyPatch();
        $base = (int) $user->sync_revision;
        $receipt = isset($args['operation_id']) && ! ($args['dry_run'] ?? false) && $token
            ? ['token_id' => $token->id, 'operation_id' => $args['operation_id']] : null;
        if ($receipt) {
            ksort($args);
            $fingerprint = hash('sha256', json_encode([$tool->name, $args], JSON_THROW_ON_ERROR));
            $saved = DB::table('mcp_receipts')->where($receipt)->where('expires_at', '>', now())->first();
            if ($saved) {
                if ($fingerprint !== $saved->fingerprint) {
                    throw new McpToolException('operation_conflict', 'operation_id was used with other arguments');
                }

                return json_decode(Crypt::decryptString($saved->result), true, 512, JSON_THROW_ON_ERROR);
            }
        }
        if (isset($args['expected_revision']) && $base !== $args['expected_revision']) {
            throw new McpToolException('revision_conflict', 'Board changed. Preview the operation again.');
        }
        $this->before = $this->serializer->document($user, index: false);
        $board = isset($args['board']) ? BoardQuery::board($this->before, $args['board'])['board'] : null;
        if ($token?->board_ids !== null && ! in_array($board['id'] ?? null, $token->board_ids, true)) {
            throw new McpToolException('board_not_found', 'Board not available');
        }
        $this->guardId($tool->name, $args, $board);
        $result = ($tool->handler)($args);
        if ($args['dry_run'] ?? false) {
            $result['patch'] = $this->preview;
            $result['baseRevision'] = $base;
        }
        $this->bounded($result);
        if ($receipt) {
            DB::table('mcp_receipts')->where('token_id', $receipt['token_id'])->where('expires_at', '<=', now())->delete();
            DB::table('mcp_receipts')->insert($receipt + ['fingerprint' => $fingerprint,
                'result' => Crypt::encryptString(json_encode($result, JSON_THROW_ON_ERROR)), 'expires_at' => now()->addDay()]);
        }

        return $result;
    }

    private function bounded(array $result): array
    {
        if (strlen(json_encode($result, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR)) > 4194304) {
            throw new McpToolException('result_too_large', 'Request a smaller fragment');
        }

        return $result;
    }

    private function guardId(string $name, array $args, ?array $board): void
    {
        if (! isset($args['id'])) {
            return;
        }
        $items = match ($name) {
            'board_create' => $this->before['boards'],
            'task_create','task_duplicate' => $board['tasks'],
            'column_create','column_duplicate' => BoardQuery::columns($board, $args['cut']),
            'selection_create' => $board['selections'],
            default => [],
        };
        foreach ($items as $item) {
            foreach (['id', 'key', 'code', 'name'] as $field) {
                if (isset($item[$field]) && mb_strtolower($item[$field]) === mb_strtolower($args['id'])) {
                    throw new McpToolException('id_conflict', 'This identifier is in use');
                }
            }
        }
    }

    public function commit(array $patch, array $args): array
    {
        $user = $this->owner ?? throw new \LogicException('Missing write context');
        if (array_sum(array_map('count', $patch)) > 5000 || strlen(json_encode($patch, JSON_THROW_ON_ERROR)) > 4194304) {
            throw new McpToolException('operation_too_large', 'Reduce the size of the operation');
        }
        $this->preview = $patch;
        $after = SyncOps::apply($this->before, $patch);
        $parsed = $this->serializer->parse($after);
        foreach ($parsed['boards'] as $board) {
            $assignees = array_fill_keys(array_column($board['assignees'], 'id'), true);
            foreach (['tracks', 'tags', 'types', 'assignees', 'selections'] as $collection) {
                foreach ($board[$collection] as $entity) {
                    if (trim($entity['name']) === '' || mb_strlen($entity['name']) > 191) {
                        throw new McpToolException('board_invalid', 'Entity name must contain 1 to 191 characters');
                    }
                }
            }
            $tracks = array_fill_keys(array_column($board['tracks'], 'id'), true);
            foreach ($board['tasks'] as $task) {
                if (array_diff_key(array_fill_keys($task['assignees'] ?? [], true), $assignees)) {
                    throw new McpToolException('board_invalid', 'Unknown assignee');
                }
                if (! isset($tracks[$task['track_id']])) {
                    throw new McpToolException('board_invalid', 'Task must reference a track');
                }
            }
        }
        $changed = $this->serializer->parse($this->before) !== $parsed;
        $dryRun = $args['dry_run'] ?? false;
        $revision = null;
        if ($changed && ! $dryRun) {
            $journal = $this->ops->persist($user, [['id' => (string) Str::uuid(), 'patch' => $patch]], $this->before, $after);
            $revision = $journal['revision'];
            $after = $journal['document'];
        }

        return ['changed' => $changed, 'revision' => $revision, 'dryRun' => $dryRun, 'document' => $after];
    }

    public function setActive(string $id, bool $dryRun): bool
    {
        $user = $this->owner;
        if ($user->active_board_id === $id) {
            return false;
        }
        if (! $dryRun) {
            $user->active_board_id = $id;
            $user->save();
        }

        return true;
    }

    public static function emptyPatch(): array
    {
        return ['upserts' => [], 'deletes' => [], 'orders' => []];
    }
}
