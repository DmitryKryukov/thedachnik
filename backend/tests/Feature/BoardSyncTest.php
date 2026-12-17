<?php

namespace Tests\Feature;

use App\Services\Board\SyncOps;
use Tests\ApiTestCase;

class BoardSyncTest extends ApiTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->postJson('/api/register', ['name' => 'Синк', 'code' => '123456']);
    }

    /**
     * Полный v5-снимок: три задачи и выборка с членством — минимально
     * достаточный документ для операционных сценариев.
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
                    'name' => 'Задачи',
                    'icon' => 'task-list',
                    'tracks' => [
                        ['id' => 'A', 'name' => 'Огород'],
                        ['id' => 'B', 'name' => 'Дом'],
                    ],
                    'tasks' => [
                        [
                            'id' => 't1',
                            'title' => 'Первая',
                            'description' => '',
                            'status' => 'Open',
                            'createdAt' => '2026-01-01T00:00:00.000Z',
                            'trackId' => 'A',
                        ],
                        [
                            'id' => 't2',
                            'title' => 'Вторая',
                            'description' => '',
                            'status' => 'Open',
                            'createdAt' => '2026-01-01T00:00:00.000Z',
                            'trackId' => 'A',
                        ],
                    ],
                    'tags' => [],
                    'types' => [],
                    'assignees' => [],
                    'selections' => [
                        ['id' => 's1', 'name' => 'Спринт', 'taskIds' => []],
                    ],
                ],
            ],
        ];
    }

    public function test_contract_fixtures_apply_mirrored(): void
    {
        $fixturePath = base_path('../tests/fixtures/board-ops.json');
        $this->assertFileExists($fixturePath);
        $fixture = json_decode((string) file_get_contents($fixturePath), true);
        foreach ($fixture['cases'] as $case) {
            $result = SyncOps::apply($case['before'], $case['patch']);
            $this->assertSame(
                json_decode(json_encode($case['after']['boards']), true),
                json_decode(json_encode($result['boards']), true),
                'кейс: '.$case['name'],
            );
        }

        // Идемпотентность: повторное применение ничего не меняет.
        foreach ($fixture['cases'] as $case) {
            $once = SyncOps::apply($case['before'], $case['patch']);
            $this->assertSame(
                json_decode(json_encode($once), true),
                json_decode(json_encode(SyncOps::apply($once, $case['patch'])), true),
            );
        }
    }

    public function test_ops_apply_assign_keys_and_advance_revision(): void
    {
        $this->putJson('/api/board', $this->document())->assertOk();
        // replace-контракт двигает ревизию и схлопывает журнал.
        $afterPut = $this->getJson('/api/board')->json('rev');
        $this->assertSame(1, $afterPut);

        $response = $this->postJson('/api/board/ops', [
            'ops' => [
                [
                    'id' => 'op-1',
                    'patch' => [
                        'upserts' => [
                            ['scope' => 'board-1', 'kind' => 'task', 'id' => 't1', 'fields' => ['title' => 'Первая!']],
                            ['scope' => 'board-1', 'kind' => 'task', 'id' => 't9', 'fields' => [
                                'title' => 'Новая',
                                'trackId' => 'B',
                                'description' => '',
                                'status' => 'Open',
                                'createdAt' => '2026-02-01T00:00:00.000Z',
                            ]],
                        ],
                        'deletes' => [],
                        'orders' => [['scope' => 'board-1', 'list' => 'tasks', 'ids' => ['t1', 't2', 't9']]],
                    ],
                ],
            ],
        ]);
        $response->assertOk();
        $this->assertSame(2, $response->json('revision'));

        // Эхо операций обогащено ключами: создатель получает адрес новой задачи.
        $echoed = $response->json('ops.0.patch.upserts');
        $created = collect($echoed)->firstWhere('id', 't9');
        $this->assertNotEmpty($created['fields']['key'] ?? null);
        $renamed = collect($echoed)->firstWhere('id', 't1');
        $this->assertArrayHasKey('title', $renamed['fields']);

        // Документ отражает операции, ключи созданной задачи видны через GET.
        $boards = $this->getJson('/api/board')->json('boards.0');
        $this->assertSame('Первая!', collect($boards['tasks'])->firstWhere('id', 't1')['title']);
        $this->assertSame('Новая', collect($boards['tasks'])->firstWhere('id', 't9')['title']);
        $this->assertSame('A', collect($boards['tasks'])->firstWhere('id', 't1')['trackId']);
    }

    public function test_empty_string_fields_survive_and_null_removes(): void
    {
        // Пустая строка — легальное значение (описание задачи), null — «поле
        // убрано». Регресс: глобальный ConvertEmptyStringsToNull превращал ''
        // в null и стирал описания свежесозданных задач.
        $this->putJson('/api/board', $this->document())->assertOk();
        $response = $this->postJson('/api/board/ops', [
            'ops' => [[
                'id' => 'op-empty',
                'patch' => [
                    'upserts' => [
                        ['scope' => 'board-1', 'kind' => 'task', 'id' => 't1', 'fields' => ['description' => '', 'type' => 'Доработка']],
                        ['scope' => 'board-1', 'kind' => 'task', 'id' => 't1', 'fields' => ['type' => null]],
                    ],
                    'deletes' => [],
                    'orders' => [],
                ],
            ]],
        ]);
        $response->assertOk();

        $tasks = collect($this->getJson('/api/board')->json('boards.0.tasks'));
        $this->assertSame('', $tasks->firstWhere('id', 't1')['description'], 'пустая строка пережила операцию');
        $this->assertArrayNotHasKey('type', $tasks->firstWhere('id', 't1'), 'null удалил необязательное поле');

        // Эхо операции тоже несёт '' — принимающие вкладки не теряют поле.
        $echoed = collect($response->json('ops.0.patch.upserts'));
        $this->assertSame('', collect($echoed)->firstWhere('id', 't1')['fields']['description']);
    }

    public function test_deltas_by_revision_and_full_on_collapse(): void
    {
        $this->putJson('/api/board', $this->document())->assertOk();

        $this->postJson('/api/board/ops', [
            'ops' => [[
                'id' => 'op-1',
                'patch' => ['upserts' => [['scope' => 'board-1', 'kind' => 'task', 'id' => 't1', 'fields' => ['title' => 'Правка']]],
                    'deletes' => [], 'orders' => []],
            ]],
        ])->assertOk();

        // Дельты после ревизии: одна операция — правка заголовка.
        $deltas = $this->getJson('/api/board/ops?since=1')->json();
        $this->assertSame(2, $deltas['revision']);
        $this->assertCount(1, $deltas['ops']);
        $this->assertSame('Правка', $deltas['ops'][0]['patch']['upserts'][0]['fields']['title']);

        // Пустой хвост без дырок: операций нет.
        $tail = $this->getJson('/api/board/ops?since=2')->json();
        $this->assertSame([], $tail['ops']);

        // Replace-контракт (импорт/старая вкладка) схлопывает журнал: клиент
        // без покрытия получает полный документ.
        $this->putJson('/api/board', $this->document())->assertOk();
        $afterReplace = $this->getJson('/api/board/ops?since=1')->json();
        $this->assertTrue($afterReplace['full']);
        $this->assertNotEmpty($afterReplace['document']['boards']);
        $this->assertSame(3, $afterReplace['revision']);
    }
}
