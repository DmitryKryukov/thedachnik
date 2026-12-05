<?php

namespace Tests\Feature;

use Tests\ApiTestCase;

class BoardTest extends ApiTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->postJson('/api/register', ['name' => 'Ася', 'code' => '123456']);
    }

    /**
     * Полный v5-снимок с двумя досками: мета, содержимое всех сущностей,
     * выборки с членством и два сепаратора с одинаковым дефис-именем.
     *
     * @return array<string, mixed>
     */
    private function document(): array
    {
        return [
            'version' => 5,
            'activeBoardId' => 'board-2',
            'boards' => [
                [
                    'id' => 'board-1',
                    'name' => 'Задачи',
                    'icon' => 'task-list',
                    'tracks' => [
                        ['id' => 'track-a', 'name' => 'Огород', 'color' => 'green', 'excludedFromCuts' => true],
                        ['id' => 'default', 'name' => 'Дом'],
                        ['id' => 'track-sep', 'name' => '—', 'separator' => true],
                    ],
                    'tasks' => [
                        [
                            'id' => 't1',
                            'title' => 'Полить грядки',
                            'description' => '<p>Тёплой водой</p>',
                            'status' => 'Open',
                            'createdAt' => '2026-11-03T10:00:00.000Z',
                            'trackId' => 'track-a',
                            'priority' => 'major',
                            'type' => 'Доработка',
                            'tags' => ['срочное', 'лето'],
                            'assignees' => ['asya', 'vlad'],
                        ],
                        [
                            'id' => 't2',
                            'title' => 'Закрыть теплицу',
                            'description' => '',
                            'status' => 'Closed',
                            'createdAt' => '2026-11-02T09:30:00.000Z',
                            'trackId' => 'default',
                            'archived' => true,
                        ],
                    ],
                    'tags' => [
                        ['name' => 'срочное', 'color' => 'red', 'icon' => 'bolt'],
                        ['name' => 'лето'],
                        ['name' => '—', 'separator' => true, 'id' => 'sep-1'],
                        ['name' => '—', 'separator' => true],
                    ],
                    'types' => [
                        ['name' => 'Доработка', 'completeOnAdd' => true],
                        ['name' => '—', 'separator' => true],
                    ],
                    'assignees' => [
                        ['id' => 'asya', 'name' => 'Ася', 'color' => 'pink'],
                        ['id' => 'vlad', 'name' => 'Влад'],
                        ['id' => 'sep-a', 'name' => '—', 'separator' => true],
                    ],
                    'selections' => [
                        ['id' => 'sel-1', 'name' => 'Спринт 1', 'icon' => 'sprint', 'color' => 'blue',
                            'taskIds' => ['t2', 't1']],
                        ['id' => 'sel-2', 'name' => 'Пустая выборка'],
                    ],
                ],
                [
                    'id' => 'board-2',
                    'name' => 'Инициативы',
                    'icon' => 'team',
                    'color' => 'cyan',
                    'tracks' => [['id' => 'b2-track', 'name' => 'Планы', 'completeOnMove' => true]],
                    'tasks' => [
                        ['id' => 'b2-t1', 'title' => 'Идея', 'description' => '', 'status' => 'Open',
                            'createdAt' => '2026-11-04T08:00:00.000Z', 'trackId' => 'b2-track'],
                    ],
                    'selections' => [
                        ['id' => 'b2-sel', 'name' => 'К плану', 'taskIds' => ['b2-t1']],
                    ],
                ],
            ],
        ];
    }

    public function test_put_then_get_roundtrips_boards_and_selections_in_order(): void
    {
        $this->putJson('/api/board', $this->document())->assertStatus(200);

        $response = $this->getJson('/api/board');
        $response->assertOk();
        $document = $response->json();
        $this->assertSame(5, $document['version']);
        $this->assertSame('board-2', $document['activeBoardId']);
        $this->assertSame(['board-1', 'board-2'], array_column($document['boards'], 'id'));

        $board = $document['boards'][0];
        $this->assertSame('Задачи', $board['name']);
        $this->assertSame('task-list', $board['icon']);
        $this->assertArrayNotHasKey('color', $board);

        $this->assertSame(['track-a', 'default', 'track-sep'],
            array_column($board['tracks'], 'id'));
        $this->assertSame('Огород', $board['tracks'][0]['name']);
        $this->assertSame('green', $board['tracks'][0]['color']);
        $this->assertTrue($board['tracks'][0]['excludedFromCuts']);
        $this->assertTrue($board['tracks'][2]['separator']);
        $this->assertArrayNotHasKey('completeOnMove', $board['tracks'][0]);

        $this->assertSame(['t1', 't2'], array_column($board['tasks'], 'id'));
        $task = $board['tasks'][0];
        $this->assertSame('Полить грядки', $task['title']);
        $this->assertSame('<p>Тёплой водой</p>', $task['description']);
        $this->assertSame('Open', $task['status']);
        $this->assertSame('track-a', $task['trackId']);
        $this->assertSame('major', $task['priority']);
        $this->assertSame('Доработка', $task['type']);
        $this->assertSame(['срочное', 'лето'], $task['tags']);
        $this->assertSame(['asya', 'vlad'], $task['assignees']);
        // ISO-дата читается одинаково до и после хранения.
        $this->assertEquals(
            strtotime('2026-11-03T10:00:00.000Z'),
            strtotime($task['createdAt']),
        );
        $this->assertTrue($board['tasks'][1]['archived']);
        $this->assertArrayNotHasKey('priority', $board['tasks'][1]);

        $this->assertSame(['срочное', 'лето', '—', '—'],
            array_column($board['tags'], 'name'));
        $this->assertSame('sep-1', $board['tags'][2]['id']);
        $this->assertArrayNotHasKey('id', $board['tags'][0]);
        $this->assertTrue($board['types'][0]['completeOnAdd']);
        $this->assertSame(['asya', 'vlad', 'sep-a'],
            array_column($board['assignees'], 'id'));
        $this->assertSame('Ася', $board['assignees'][0]['name']);

        // Выборки: порядок членства сохранён, пустая — с пустым taskIds.
        $this->assertSame(['sel-1', 'sel-2'], array_column($board['selections'], 'id'));
        $this->assertSame(['t2', 't1'], $board['selections'][0]['taskIds']);
        $this->assertSame('Спринт 1', $board['selections'][0]['name']);
        $this->assertSame('sprint', $board['selections'][0]['icon']);
        $this->assertSame([], $board['selections'][1]['taskIds']);
        $this->assertArrayNotHasKey('icon', $board['selections'][1]);

        $second = $document['boards'][1];
        $this->assertSame('Инициативы', $second['name']);
        $this->assertSame('cyan', $second['color']);
        $this->assertTrue($second['tracks'][0]['completeOnMove']);
        $this->assertSame(['b2-t1'], $second['selections'][0]['taskIds']);
    }

    public function test_empty_content_board_roundtrips_with_empty_arrays(): void
    {
        $this->putJson('/api/board', [
            'version' => 5,
            'activeBoardId' => 'board-1',
            'boards' => [
                ['id' => 'board-1', 'name' => 'Задачи',
                    'tracks' => [], 'tasks' => [], 'tags' => [], 'types' => [],
                    'assignees' => [], 'selections' => []],
            ],
        ])->assertStatus(200);

        $document = $this->getJson('/api/board')->json();
        $this->assertSame(5, $document['version']);
        $this->assertSame('board-1', $document['activeBoardId']);
        foreach (['tracks', 'tasks', 'tags', 'types', 'assignees', 'selections'] as $key) {
            $this->assertSame([], $document['boards'][0][$key]);
        }
    }

    public function test_put_replaces_previous_registry(): void
    {
        $this->putJson('/api/board', $this->document());
        $second = $this->document();
        $second['boards'] = [
            ['id' => 'fresh', 'name' => 'Свежая',
                'tasks' => [['id' => 'only', 'title' => 'Единственная', 'description' => '',
                    'status' => 'Open', 'createdAt' => '2026-11-05T10:00:00.000Z']]],
        ];
        $second['activeBoardId'] = 'fresh';
        $this->putJson('/api/board', $second)->assertStatus(200);

        $document = $this->getJson('/api/board')->json();
        $this->assertSame(['fresh'], array_column($document['boards'], 'id'));
        $this->assertSame(['only'], array_column($document['boards'][0]['tasks'], 'id'));
        $this->assertSame([], $document['boards'][0]['tracks']);
        $this->assertSame('fresh', $document['activeBoardId']);
    }

    public function test_unknown_active_board_falls_back_to_first_board(): void
    {
        $document = $this->document();
        $document['activeBoardId'] = 'ghost';
        $this->putJson('/api/board', $document)->assertStatus(200);

        $stored = $this->getJson('/api/board')->json();
        $this->assertSame('board-1', $stored['activeBoardId']);
    }

    public function test_boards_of_different_users_are_isolated(): void
    {
        $this->putJson('/api/board', $this->document());
        $this->postJson('/api/logout');

        $this->postJson('/api/register', ['name' => 'Влад', 'code' => '654321']);
        $document = $this->getJson('/api/board')->json();
        // Пустой сервер у нового пользователя; чужие данные не видны.
        $this->assertSame([], $document['boards']);

        $this->putJson('/api/board', $this->document());
        $this->postJson('/api/logout');

        $this->postJson('/api/login', ['name' => 'Ася', 'code' => '123456']);
        $asias = $this->getJson('/api/board')->json();
        $this->assertSame(['board-1', 'board-2'], array_column($asias['boards'], 'id'));
        $this->assertSame(['t1', 't2'], array_column($asias['boards'][0]['tasks'], 'id'));
        $this->assertSame(['sel-1', 'sel-2'], array_column($asias['boards'][0]['selections'], 'id'));
    }

    public function test_empty_registry_put_wipes_boards(): void
    {
        $this->putJson('/api/board', $this->document());
        $this->putJson('/api/board', ['version' => 5, 'activeBoardId' => '', 'boards' => []])->assertStatus(200);

        $document = $this->getJson('/api/board')->json();
        $this->assertSame([], $document['boards']);
        $this->assertSame('', $document['activeBoardId']);
    }

    public function test_invalid_documents_are_rejected(): void
    {
        $base = $this->document();

        $wrongVersion = $base;
        $wrongVersion['version'] = 4;
        $this->putJson('/api/board', $wrongVersion)->assertStatus(422);

        $missingBoardsKey = $base;
        unset($missingBoardsKey['boards']);
        $this->putJson('/api/board', $missingBoardsKey)->assertStatus(422);

        $boardsNotArray = $base;
        $boardsNotArray['boards'] = 'nope';
        $this->putJson('/api/board', $boardsNotArray)->assertStatus(422);

        $duplicateBoard = $base;
        $duplicateBoard['boards'][1]['id'] = 'board-1';
        $this->putJson('/api/board', $duplicateBoard)->assertStatus(422);

        $boardWithoutName = $base;
        unset($boardWithoutName['boards'][0]['name']);
        $this->putJson('/api/board', $boardWithoutName)->assertStatus(422);

        $missingTitle = $base;
        unset($missingTitle['boards'][0]['tasks'][0]['title']);
        $this->putJson('/api/board', $missingTitle)->assertStatus(422);

        $badStatus = $base;
        $badStatus['boards'][0]['tasks'][0]['status'] = 'Frozen';
        $this->putJson('/api/board', $badStatus)->assertStatus(422);

        $badPriority = $base;
        $badPriority['boards'][0]['tasks'][0]['priority'] = 'ultra';
        $this->putJson('/api/board', $badPriority)->assertStatus(422);

        $duplicateTask = $base;
        $duplicateTask['boards'][0]['tasks'][1]['id'] = 't1';
        $this->putJson('/api/board', $duplicateTask)->assertStatus(422);

        $duplicateTag = $base;
        $duplicateTag['boards'][0]['tags'][1]['name'] = 'СРОЧНОЕ';
        $this->putJson('/api/board', $duplicateTag)->assertStatus(422);

        $duplicateSelection = $base;
        $duplicateSelection['boards'][0]['selections'][1]['id'] = 'sel-1';
        $this->putJson('/api/board', $duplicateSelection)->assertStatus(422);

        $selectionWithoutName = $base;
        unset($selectionWithoutName['boards'][0]['selections'][0]['name']);
        $this->putJson('/api/board', $selectionWithoutName)->assertStatus(422);

        $tasksNotArray = $base;
        $tasksNotArray['boards'][0]['tasks'] = 'nope';
        $this->putJson('/api/board', $tasksNotArray)->assertStatus(422);
    }

    public function test_board_requires_auth(): void
    {
        $this->postJson('/api/logout');
        $this->getJson('/api/board')->assertUnauthorized();
        $this->putJson('/api/board', $this->document())->assertUnauthorized();
    }
}
