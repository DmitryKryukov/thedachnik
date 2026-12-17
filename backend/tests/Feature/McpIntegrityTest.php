<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\Board\BoardOpsService;
use App\Services\Mcp\McpContext;
use App\Services\Mcp\McpToolException;
use App\Services\Mcp\McpToolset;
use App\Services\Mcp\SyncPatch;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;

class McpIntegrityTest extends ApiTestCase
{
    private function fixture(): array
    {
        $this->postJson('/api/register', ['name' => 'Тест', 'code' => '123456'])->assertCreated();
        $board = json_decode(file_get_contents(base_path('../tests/fixtures/mcp-ops.json')), true)['cases'][1]['board'];
        $board['id'] = 'b1';
        $board['name'] = 'Тест';
        $board['tasks'][1]['status'] = 'Closed';
        $board['tracks'][] = ['id' => 'tr2', 'name' => 'Прочее'];
        $board['tasks'][] = array_replace($board['tasks'][0], ['id' => 't3', 'title' => 'План']);
        $doc = $this->putJson('/api/board', ['version' => 5, 'activeBoardId' => 'b1', 'boards' => [$board]])->assertOk()->json();
        app(McpContext::class)->authenticate(User::firstOrFail(), false);

        return $doc;
    }

    private function tool(string $name, array $args): array
    {
        return app(McpToolset::class)->call($name, $args + ['board' => 'b1']);
    }

    private function snapshot(): array
    {
        return $this->getJson('/api/board')->assertOk()->json();
    }

    public static function collisions(): array
    {
        return [
            ['board_create', ['id' => 'b1']],
            ['task_create', ['id' => 't1', 'track' => 'tr1', 'title' => 'Новая']],
            ['task_duplicate', ['task' => 't2', 'id' => 't1']],
            ['selection_create', ['name' => 'Новая', 'id' => 's1']],
            ['column_create', ['name' => 'Новый', 'cut' => 'track', 'id' => 'tr1']],
            ['column_duplicate', ['column' => 'tr2', 'cut' => 'track', 'id' => 'tr1']],
        ];
    }

    #[DataProvider('collisions')]
    public function test_create_never_replaces_existing_data(string $name, array $args): void
    {
        $before = $this->fixture();
        if ($name !== 'board_create') {
            $args['board'] = 'b1';
        }

        try {
            app(McpToolset::class)->call($name, $args);
            $this->fail('Expected collision');
        } catch (McpToolException $e) {
            $this->assertSame('id_conflict', $e->errorCode);
        }

        $this->assertSame($before, $this->snapshot());
        $this->assertDatabaseCount('board_ops', 0);
    }

    public function test_no_track_creates_container_in_same_patch(): void
    {
        $this->fixture();
        app(McpToolset::class)->call('board_create', ['id' => 'b2', 'name' => 'Планирование']);

        $result = $this->tool('task_create', ['board' => 'b2', 'title' => 'Список']);

        $this->assertSame(3, $result['revision']);
        $this->assertSame('default', $this->snapshot()['boards'][1]['tracks'][0]['id']);
        $this->assertSame(['track', 'task'], array_column($this->getJson('/api/board/ops?since=2')->json('ops.0.patch.upserts'), 'kind'));
    }

    public function test_merged_tasks_emit_a_json_list(): void
    {
        $this->fixture();

        $this->tool('task_merge', ['source' => 't1', 'target' => 't2']);

        $this->assertSame(['t2', 't3'], $this->getJson('/api/board/ops?since=1')->assertOk()->json('ops.0.patch.orders.0.ids'));
    }

    public function test_long_lived_context_keeps_monotone_revisions(): void
    {
        $this->fixture();
        $second = User::firstOrFail();
        foreach (['t1', 't2'] as $id) {
            $patch = (new SyncPatch)->upsert('b1', 'task', $id, ['title' => 'Строка '.$id]);
            app(BoardOpsService::class)->append($second, [['id' => 'edit-'.$id, 'patch' => $patch->toArray()]]);
        }

        $result = $this->tool('task_update', ['task' => 't3', 'title' => 'Отчёт']);

        $this->assertSame(4, $result['revision']);
        $this->assertSame(4, $this->snapshot()['rev']);
        $this->assertSame(['Строка t1', 'Строка t2', 'Отчёт'], array_column($this->snapshot()['boards'][0]['tasks'], 'title'));
        $this->assertCount(1, $this->getJson('/api/board/ops?since=3')->json('ops'));
    }

    public function test_flush_includes_unseen_agent_operations_and_echo(): void
    {
        $this->fixture();
        $this->tool('task_update', ['task' => 't1', 'title' => 'Правка 1']);
        $patch = (new SyncPatch)->upsert('b1', 'task', 't2', ['title' => 'Правка 2']);

        $ack = $this->postJson('/api/board/ops', ['since' => 1, 'ops' => [['id' => 'edit', 'patch' => $patch->toArray()]]])->assertOk()->json();

        $this->assertSame(3, $ack['revision']);
        $this->assertSame(['t1', 't2'], array_map(fn (array $op) => $op['patch']['upserts'][0]['id'], $ack['ops']));
    }

    public function test_failed_journal_insert_rolls_back_snapshot(): void
    {
        $before = $this->fixture();
        DB::connection()->beforeExecuting(function (string $sql): void {
            if (str_starts_with($sql, 'insert into') && str_contains($sql, 'board_ops')) {
                throw new \RuntimeException('test-journal-unavailable');
            }
        });

        try {
            $this->tool('task_update', ['task' => 't1', 'title' => 'Новая запись']);
            $this->fail('Expected journal error');
        } catch (\RuntimeException $e) {
            $this->assertSame('test-journal-unavailable', $e->getMessage());
        }

        $this->assertSame($before, $this->snapshot());
    }

    public function test_recovery_migration_preserves_tasks_and_forces_snapshot_on_duplicate_revisions(): void
    {
        $this->fixture();
        $migration = require database_path('migrations/2026_12_17_143541_harden_board_sync.php');
        $migration->down();
        DB::table('tasks')->where('id', 't1')->update(['track_id' => 'default']);
        $row = ['user_id' => User::firstOrFail()->id, 'revision' => 5, 'operation' => '{}', 'created_at' => now()];
        DB::table('board_ops')->insert([$row, $row]);
        $migration->up();

        $reply = $this->getJson('/api/board/ops?since=5')->assertOk()->assertJsonPath('full', true)->assertJsonPath('revision', 6);
        $this->assertContains('default', array_column($reply->json('document.boards.0.tracks'), 'id'));
        $this->assertDatabaseCount('tasks', 3);
        $this->assertDatabaseCount('board_ops', 0);
    }

    public function test_retry_of_acknowledged_post_does_not_reapply_old_title(): void
    {
        $this->fixture();
        $patch = (new SyncPatch)->upsert('b1', 'task', 't1', ['title' => 'Первое']);
        $payload = ['since' => 1, 'ops' => [['id' => 'local', 'patch' => $patch->toArray()]]];
        $this->postJson('/api/board/ops', $payload)->assertOk();
        $this->tool('task_update', ['task' => 't1', 'title' => 'Последнее']);
        $this->postJson('/api/board/ops', $payload)->assertJsonPath('revision', 3)->assertJsonCount(2, 'ops');
        $this->assertSame('Последнее', $this->snapshot()['boards'][0]['tasks'][0]['title']);
    }

    public function test_no_op_and_counters_exclude_archived_and_closed_tasks(): void
    {
        $this->fixture();
        for ($i = 0; $i < 2; $i++) {
            $result = $this->tool('column_update', ['cut' => 'track', 'column' => 'tr1', 'complete_on_move' => false]);
            $this->assertFalse($result['changed']);
            $this->assertNull($result['revision']);
        }
        $columns = $this->tool('board_summary', [])['columns'];
        $this->assertSame(2, $columns['type'][0]['open']);
        $this->tool('task_archive', ['task' => 't3']);
        $columns = $this->tool('board_summary', [])['columns'];
        $this->assertSame(2, $columns['track'][0]['tasks']);
        $this->assertSame(1, $columns['type'][0]['open']);
        $fragment = $this->tool('board_export', ['cut' => 'track', 'value' => 'tr1']);
        $this->assertSame(5, $fragment['version']);
        $this->assertSame(['t1', 't2'], array_column($fragment['tasks'], 'id'));
    }

    public function test_task_positions_selection_anchors_and_column_indexes(): void
    {
        $original = $this->fixture();
        $ids = fn () => array_column($this->snapshot()['boards'][0]['tasks'], 'id');
        $this->tool('task_update', ['task' => 't1', 'position' => 'end']);
        $this->assertSame(['t2', 't3', 't1'], $ids());
        $this->tool('task_update', ['task' => 't1', 'position' => 'start']);
        $this->assertSame(['t1', 't2', 't3'], $ids());
        $this->tool('task_update', ['task' => 't1', 'position' => 'after', 'after_task' => $original['boards'][0]['tasks'][1]['key']]);
        $this->assertSame(['t2', 't1', 't3'], $ids());
        $this->tool('task_move', ['task' => 't3', 'track' => 'tr1', 'position' => 'start']);
        $this->assertSame(['t3', 't2', 't1'], $ids());
        $this->tool('task_update', ['task' => 't2', 'track' => 'tr2']);
        $result = $this->tool('selection_add_task', ['task' => 't3', 'position' => 'after', 'after_task' => 't1', 'selection' => 's1']);
        $this->assertSame(['t1', 't3', 't2'], $result['taskIds']);
        $this->tool('column_duplicate', ['cut' => 'track', 'column' => 'tr1', 'id' => 'tr3', 'index' => 0, 'with_tasks' => 'none']);
        $board = $this->snapshot()['boards'][0];
        $this->assertSame(['tr3', 'tr1', 'tr2'], array_column($board['tracks'], 'id'));
        $this->assertSame('tr2', array_column($board['tasks'], 'trackId', 'id')['t2']);
    }

    public function test_reusing_tag_and_type_names_preserves_renamed_entities_and_members(): void
    {
        $this->fixture();
        $this->tool('task_update', ['task' => 't1', 'tags' => ['Сезон'], 'type' => 'Сезон']);
        foreach (['tag', 'type'] as $cut) {
            $this->tool('column_update', ['cut' => $cut, 'column' => 'Сезон', 'name' => 'Осень']);
            $this->tool('column_create', ['cut' => $cut, 'name' => 'Сезон']);
            $items = $this->snapshot()['boards'][0][$cut.'s'];
            $this->assertContains('Осень', array_column($items, 'name'));
            $this->assertContains('Сезон', array_column($items, 'name'));
            $this->assertSame([], $this->tool('board_export', ['cut' => $cut, 'value' => 'Сезон'])['tasks']);
        }
        $task = $this->snapshot()['boards'][0]['tasks'][0];
        $this->assertSame(['Осень'], $task['tags']);
        $this->assertSame('Осень', $task['type']);
    }

    public function test_unchanged_board_is_not_recreated_or_queried_by_targeted_read(): void
    {
        $this->fixture();
        app(McpToolset::class)->call('board_create', ['id' => 'other']);
        DB::enableQueryLog();
        $this->tool('task_get', ['task' => 't1']);
        $bindings = array_merge(...array_column(DB::getQueryLog(), 'bindings'));
        $this->assertNotContains('other', $bindings);
        DB::flushQueryLog();
        $this->tool('task_update', ['task' => 't1', 'title' => 'Обновление']);
        $queries = DB::getQueryLog();
        DB::disableQueryLog();
        $this->assertLessThan(30, count($queries));
        $this->assertFalse(collect($queries)->contains(fn ($q) => str_starts_with($q['query'], 'delete from "tasks"')));
        $this->assertTrue(collect($queries)->contains(fn ($q) => str_starts_with($q['query'], 'update "tasks"')));
    }

    public function test_every_write_tool_can_preview_without_board_journal_or_profile_changes(): void
    {
        $this->fixture();
        $this->tool('board_update', ['name' => 'Первая']);
        app(McpToolset::class)->call('board_create', ['id' => 'other']);
        $before = $this->snapshot();
        $track = ['cut' => 'track', 'column' => 'tr1'];
        $tag = ['cut' => 'tag', 'column' => 'лето'];
        $task = ['task' => 't1'];
        $selection = ['selection' => 's1'];
        $calls = [
            'board_create' => ['id' => 'preview'],
            'board_update' => ['board' => 'other', 'name' => 'Другая', 'set_active' => true],
            'board_archive_all' => [],
            'board_delete_archive' => [],
            'board_delete' => ['board' => 'other'],
            'task_create' => ['track' => 'tr1', 'title' => 'Создание'],
            'task_update' => $task + ['priority' => null, 'title' => 'Изменение'],
            'task_append_description' => $task + ['text' => 'Фрагмент'],
            'task_move' => $task + ['track' => 'tr2'],
            'task_duplicate' => $task,
            'task_merge' => ['source' => 't1', 'target' => 't2'],
            'task_archive' => $task,
            'column_create' => ['cut' => 'assignee', 'name' => 'Кирилл'],
            'column_update' => $tag + ['name' => 'Переименование'],
            'column_move' => $track + ['index' => 1],
            'column_duplicate' => $track,
            'column_strip' => $tag,
            'column_archive' => $tag,
            'column_delete' => ['cut' => 'track', 'column' => 'tr2'],
            'column_move_tasks' => ['cut' => 'track', 'from' => 'tr1', 'to' => 'tr2'],
            'column_archive_tasks' => $track,
            'column_sort' => $track + ['sort' => 'old'],
            'selection_create' => ['name' => 'Новая'],
            'selection_update' => $selection + ['name' => 'Обновлена'],
            'selection_delete' => $selection,
            'selection_add_task' => $selection + ['task' => 't3'],
            'selection_remove_task' => $selection + $task,
            'selection_reorder_tasks' => $selection + ['task_ids' => ['t2', 't1']],
        ];
        $tools = app(McpToolset::class);
        $writes = array_filter($tools->definitions(), fn ($d) => ! $d['annotations']['readOnlyHint']);
        $this->assertEqualsCanonicalizing(array_column($writes, 'name'), array_keys($calls));
        DB::enableQueryLog();
        foreach ($calls as $name => $args) {
            if ($name !== 'board_create') {
                $args += ['board' => 'b1'];
            }
            $result = $tools->call($name, $args + ['dry_run' => true, 'operation_id' => 'preview']);
            $this->assertTrue($result['dryRun'], $name);
            $this->assertSame($before['rev'], $result['baseRevision'], $name);
            $this->assertNull($result['revision'], $name);
            $this->assertSame(['upserts', 'deletes', 'orders'], array_keys($result['patch']), $name);
        }
        $writes = collect(DB::getQueryLog())->reject(fn ($q) => str_starts_with($q['query'], 'select '))->pluck('query');
        DB::disableQueryLog();
        $this->assertSame([], $writes->all());
        $this->assertSame($before, $this->snapshot());
        $this->assertDatabaseCount('board_ops', 2);
        $this->assertDatabaseCount('mcp_receipts', 0);
    }

    public function test_missing_keys_are_backfilled_per_board_and_owner(): void
    {
        $this->fixture();
        $document = $this->snapshot();
        $document['boards'][] = ['id' => 'b2', 'name' => 'Другая'] + $document['boards'][0];
        $this->putJson('/api/board', $document)->assertOk();
        $before = $this->snapshot();
        DB::table('tasks')->where(['board_id' => 'b2', 'id' => 't1'])->update(['key' => null]);
        $after = $this->snapshot();
        $this->assertSame($before['boards'][0], $after['boards'][0]);
        $this->assertNotNull($after['boards'][1]['tasks'][0]['key']);
    }
}
