<?php

namespace Tests\Feature;

use App\Models\Board;
use App\Models\Task;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Tests\ApiTestCase;

/**
 * Ключи deep links (code/number досок, key задач): ленивый бэкфилл,
 * стабильность при replace, счётчики и коды досок.
 */
class BoardKeysTest extends ApiTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->postJson('/api/register', ['name' => 'Ася', 'code' => '123456']);
    }

    /**
     * Две доски с задачами: имена дают коды DIZ и INI.
     *
     * @return array<string, mixed>
     */
    private function document(): array
    {
        return [
            'version' => 5,
            'activeBoardId' => 'board-1',
            'boards' => [
                [
                    'id' => 'board-1',
                    'name' => 'Дизайн',
                    'tracks' => [['id' => 'track-a', 'name' => 'Огород']],
                    'tasks' => [
                        ['id' => 't1', 'title' => 'Первая', 'description' => '', 'status' => 'Open',
                            'createdAt' => '2026-11-03T10:00:00.000Z', 'trackId' => 'track-a'],
                        ['id' => 't2', 'title' => 'Вторая', 'description' => '', 'status' => 'Closed',
                            'createdAt' => '2026-11-02T10:00:00.000Z', 'trackId' => 'track-a'],
                    ],
                ],
                [
                    'id' => 'board-2',
                    'name' => 'Инициативы',
                    'tracks' => [['id' => 'track-b', 'name' => 'Планы']],
                    'tasks' => [
                        ['id' => 'b2-t1', 'title' => 'Идея', 'description' => '', 'status' => 'Open',
                            'createdAt' => '2026-11-04T10:00:00.000Z', 'trackId' => 'track-b'],
                    ],
                ],
            ],
        ];
    }

    /**
     * Ключи досок и задач документа в плоском списке (для сравнения).
     *
     * @param  array<string, mixed>  $document
     * @return array<string, string>
     */
    private function keys(array $document): array
    {
        $keys = [];
        foreach ($document['boards'] as $board) {
            $keys["board {$board['id']}"] = $board['key'];
            foreach ($board['tasks'] as $task) {
                $keys["task {$task['id']}"] = $task['key'];
            }
        }

        return $keys;
    }

    public function test_put_assigns_board_and_task_keys_immediately(): void
    {
        $response = $this->putJson('/api/board', $this->document());
        $response->assertStatus(200);
        $document = $response->json();

        $this->assertSame('DIZ', $document['boards'][0]['code']);
        $this->assertSame(1, $document['boards'][0]['number']);
        $this->assertSame('DIZ-1', $document['boards'][0]['key']);
        $this->assertSame('INI-2', $document['boards'][1]['key']);
        $this->assertSame('DIZ-1', $document['boards'][0]['tasks'][0]['key']);
        $this->assertSame('DIZ-2', $document['boards'][0]['tasks'][1]['key']);
        $this->assertSame('INI-1', $document['boards'][1]['tasks'][0]['key']);
    }

    public function test_lazy_backfill_indexes_existing_rows(): void
    {
        $user = User::firstOrFail();
        Board::create(['user_id' => $user->id, 'id' => 'b1', 'name' => 'Дизайн', 'position' => 0]);
        Board::create(['user_id' => $user->id, 'id' => 'b2', 'name' => 'Инициативы', 'position' => 1]);
        Task::create(['user_id' => $user->id, 'board_id' => 'b1', 'id' => 't1',
            'track_id' => 'track-a', 'title' => 'Первая', 'description' => '', 'status' => 'Open',
            'created_at' => '2026-11-03 10:00:00', 'tags' => [], 'assignees' => [], 'position' => 0]);
        Task::create(['user_id' => $user->id, 'board_id' => 'b1', 'id' => 't2',
            'track_id' => 'track-a', 'title' => 'Вторая', 'description' => '', 'status' => 'Open',
            'created_at' => '2026-11-03 11:00:00', 'tags' => [], 'assignees' => [], 'position' => 1]);

        $document = $this->getJson('/api/board')->assertOk()->json();
        $this->assertSame('DIZ-1', $document['boards'][0]['key']);
        $this->assertSame('INI-2', $document['boards'][1]['key']);
        $this->assertSame(['DIZ-1', 'DIZ-2'],
            array_column($document['boards'][0]['tasks'], 'key'));

        // Назначенные ключи переживают повторные GET: ответы совпадают.
        $this->assertSame($this->keys($document), $this->keys($this->getJson('/api/board')->json()));
    }

    public function test_second_get_does_not_write_keys_again(): void
    {
        $user = User::firstOrFail();
        Board::create(['user_id' => $user->id, 'id' => 'b1', 'name' => 'Дизайн', 'position' => 0]);
        Task::create(['user_id' => $user->id, 'board_id' => 'b1', 'id' => 't1',
            'track_id' => 'track-a', 'title' => 'Первая', 'description' => '', 'status' => 'Open',
            'created_at' => '2026-11-03 10:00:00', 'tags' => [], 'assignees' => [], 'position' => 0]);

        $this->getJson('/api/board')->assertOk();

        $writes = [];
        DB::listen(function ($query) use (&$writes) {
            if (preg_match('/^(insert|update|delete)\s/i', $query->sql)
                && preg_match('/\b(boards|tasks|users)\b/', $query->sql)) {
                $writes[] = $query->sql;
            }
        });
        $first = $this->getJson('/api/board')->json();
        $second = $this->getJson('/api/board')->json();

        $this->assertSame([], $writes);
        $this->assertSame($this->keys($first), $this->keys($second));
    }

    public function test_repeated_put_keeps_keys_and_does_not_grow_counters(): void
    {
        $assigned = $this->putJson('/api/board', $this->document())->assertStatus(200)->json();
        $this->assertSame(2, User::firstOrFail()->next_board_number);

        // Штатный ретрай PUT (419, таймаут, дубликат события) с тем же телом.
        $again = $this->putJson('/api/board', $assigned);
        $again->assertStatus(200);
        $this->assertSame($this->keys($assigned), $this->keys($again->json()));
        $this->assertSame(2, User::firstOrFail()->next_board_number);
        $this->assertSame(['board-1', 'board-2'],
            array_column($this->getJson('/api/board')->json()['boards'], 'id'));
    }

    public function test_replace_preserves_keys_by_id_and_assigns_new_ones(): void
    {
        $assigned = $this->putJson('/api/board', $this->document())->assertStatus(200)->json();

        // Переименование не меняет ключи; новые строки получают новые.
        $storedKeys = $this->keys($assigned);
        $next = $assigned;
        $next['boards'][0]['name'] = 'Новое имя доски';
        $next['boards'][0]['tasks'][0]['title'] = 'Другое название задачи';
        $next['boards'][0]['tasks'][] = ['id' => 't3', 'title' => 'Третья', 'description' => '',
            'status' => 'Open', 'createdAt' => '2026-11-05T10:00:00.000Z'];
        $next['boards'][] = ['id' => 'board-3', 'name' => 'Спринт',
            'tasks' => [['id' => 'b3-t1', 'title' => 'Задача спринта', 'description' => '',
                'status' => 'Open', 'createdAt' => '2026-11-06T10:00:00.000Z']]];

        $document = $this->putJson('/api/board', $next)->assertStatus(200)->json();
        $keys = $this->keys($document);

        $this->assertSame($storedKeys['board board-1'], $keys['board board-1']);
        $this->assertSame($storedKeys['task t1'], $keys['task t1']);
        $this->assertSame($storedKeys['task t2'], $keys['task t2']);
        $this->assertSame('DIZ-3', $keys['task t3']);
        $this->assertSame('SPR', $document['boards'][2]['code']);
        $this->assertSame('SPR-3', $keys['board board-3']);
        $this->assertSame('SPR-1', $keys['task b3-t1']);
    }

    public function test_task_keys_follow_the_target_board_code(): void
    {
        $this->putJson('/api/board', $this->document());

        // Фрагмент из чужой доски (чужой код в ключе) не переживает импорт.
        $document = $this->getJson('/api/board')->json();
        $document['boards'][1]['tasks'][] = ['id' => 'imported', 'title' => 'Импортированная',
            'description' => '', 'status' => 'Open', 'createdAt' => '2026-11-07T10:00:00.000Z',
            'key' => 'DIZ-77', 'board_id' => 'DIZ-1'];
        $saved = $this->putJson('/api/board', $document)->assertStatus(200)->json();

        $keys = $this->keys($saved);
        $this->assertSame('INI-2', $keys['task imported']);
    }

    public function test_task_moved_between_boards_gets_new_board_code(): void
    {
        $this->putJson('/api/board', $this->document());
        $document = $this->getJson('/api/board')->json();

        $moved = $document['boards'][0]['tasks'][0];
        $document['boards'][0]['tasks'] = array_values(array_filter(
            $document['boards'][0]['tasks'],
            fn ($task) => $task['id'] !== $moved['id'],
        ));
        $document['boards'][1]['tasks'][] = $moved;

        $saved = $this->putJson('/api/board', $document)->assertStatus(200)->json();
        $this->assertSame('INI-2', $this->keys($saved)['task t1']);
    }

    public function test_board_code_collisions_get_numeric_suffix(): void
    {
        $this->putJson('/api/board', [
            'version' => 5,
            'activeBoardId' => 'board-1',
            'boards' => [
                ['id' => 'board-1', 'name' => 'Дизайн', 'tracks' => [], 'tasks' => []],
                ['id' => 'board-2', 'name' => 'Дизайн 2', 'tracks' => [], 'tasks' => []],
                ['id' => 'board-3', 'name' => 'Дизайн 3', 'tracks' => [], 'tasks' => []],
            ],
        ]);

        $document = $this->getJson('/api/board')->json();
        $this->assertSame(['DIZ', 'DIZ2', 'DIZ3'],
            array_column($document['boards'], 'code'));
        $this->assertSame(['DIZ-1', 'DIZ2-2', 'DIZ3-3'],
            array_column($document['boards'], 'key'));
    }

    public function test_frugal_names_still_get_codes(): void
    {
        $this->putJson('/api/board', [
            'version' => 5,
            'activeBoardId' => 'board-1',
            'boards' => [
                ['id' => 'board-1', 'name' => '12345', 'tracks' => [], 'tasks' => []],
                ['id' => 'board-2', 'name' => 'Ъ', 'tracks' => [], 'tasks' => []],
                ['id' => 'board-3', 'name' => 'Я', 'tracks' => [], 'tasks' => []],
            ],
        ]);

        $document = $this->getJson('/api/board')->json();
        $this->assertSame(['BRD', 'BRD2', 'YA'],
            array_column($document['boards'], 'code'));
        // Номер доски уникален, поэтому ключи не конфликтуют даже с одинаковым кодом.
        $this->assertSame(['BRD-1', 'BRD2-2', 'YA-3'],
            array_column($document['boards'], 'key'));
    }

    public function test_counters_never_regress_after_deleting_tasks(): void
    {
        $assigned = $this->putJson('/api/board', $this->document())->assertStatus(200)->json();
        $this->assertSame('DIZ-2', $this->keys($assigned)['task t2']);

        // Доска с одной задачей при полной замене: номера не переиспользуются.
        $trimmed = $assigned;
        $trimmed['boards'][0]['tasks'] = [$assigned['boards'][0]['tasks'][0]];
        $this->putJson('/api/board', $trimmed)->assertStatus(200);

        $grown = $this->getJson('/api/board')->json();
        $grown['boards'][0]['tasks'][] = ['id' => 'fresh', 'title' => 'Свежая', 'description' => '',
            'status' => 'Open', 'createdAt' => '2026-11-08T10:00:00.000Z'];
        $saved = $this->putJson('/api/board', $grown)->assertStatus(200)->json();

        $this->assertSame('DIZ-3', $this->keys($saved)['task fresh']);
    }

    public function test_board_index_command_backfills_rows(): void
    {
        $user = User::firstOrFail();
        Board::create(['user_id' => $user->id, 'id' => 'b1', 'name' => 'Дизайн', 'position' => 0]);
        Task::create(['user_id' => $user->id, 'board_id' => 'b1', 'id' => 't1',
            'track_id' => 'track-a', 'title' => 'Первая', 'description' => '', 'status' => 'Open',
            'created_at' => '2026-11-03 10:00:00', 'tags' => [], 'assignees' => [], 'position' => 0]);

        $this->artisan('board:index')->assertExitCode(0);

        $this->assertSame('DIZ-1', $this->getJson('/api/board')->json()['boards'][0]['key']);
    }

    public function test_keys_are_scoped_per_user(): void
    {
        $this->putJson('/api/board', $this->document());
        $this->postJson('/api/logout');
        $this->postJson('/api/register', ['name' => 'Влад', 'code' => '654321']);

        $this->putJson('/api/board', $this->document());
        $document = $this->getJson('/api/board')->json();
        // У второго пользователя свои номера: тот же код доски и те же ключи.
        $this->assertSame(['DIZ-1', 'INI-2'], array_column($document['boards'], 'key'));
        $this->assertSame('DIZ-1', $document['boards'][0]['tasks'][0]['key']);
    }
}
