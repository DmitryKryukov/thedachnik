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
     * Полный v4-снимок с полями всех сущностей, включая два сепаратора
     * с одинаковым дефис-именем и трек с сидовым id 'default'.
     *
     * @return array<string, mixed>
     */
    private function board(): array
    {
        return [
            'version' => 4,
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
        ];
    }

    public function test_put_then_get_roundtrips_all_entities_in_order(): void
    {
        $this->putJson('/api/board', $this->board())->assertStatus(204);

        $response = $this->getJson('/api/board');
        $response->assertOk();
        $document = $response->json();
        $this->assertSame(4, $document['version']);

        $this->assertSame(['track-a', 'default', 'track-sep'],
            array_column($document['tracks'], 'id'));
        $this->assertSame('Огород', $document['tracks'][0]['name']);
        $this->assertSame('green', $document['tracks'][0]['color']);
        $this->assertTrue($document['tracks'][0]['excludedFromCuts']);
        $this->assertTrue($document['tracks'][2]['separator']);
        $this->assertArrayNotHasKey('completeOnMove', $document['tracks'][0]);

        $this->assertSame(['t1', 't2'], array_column($document['tasks'], 'id'));
        $task = $document['tasks'][0];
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
        $this->assertTrue($document['tasks'][1]['archived']);
        $this->assertArrayNotHasKey('priority', $document['tasks'][1]);

        $this->assertSame(['срочное', 'лето', '—', '—'],
            array_column($document['tags'], 'name'));
        $this->assertSame('sep-1', $document['tags'][2]['id']);
        $this->assertArrayNotHasKey('id', $document['tags'][0]);
        $this->assertTrue($document['types'][0]['completeOnAdd']);
        $this->assertSame(['asya', 'vlad', 'sep-a'],
            array_column($document['assignees'], 'id'));
        $this->assertSame('Ася', $document['assignees'][0]['name']);
    }

    public function test_empty_put_then_get_returns_empty_arrays(): void
    {
        $this->putJson('/api/board', [
            'version' => 4,
            'tracks' => [],
            'tasks' => [],
            'tags' => [],
            'types' => [],
            'assignees' => [],
        ])->assertStatus(204);

        $document = $this->getJson('/api/board')->json();
        $this->assertSame(4, $document['version']);
        foreach (['tracks', 'tasks', 'tags', 'types', 'assignees'] as $key) {
            $this->assertSame([], $document[$key]);
        }
    }

    public function test_put_replaces_previous_board(): void
    {
        $this->putJson('/api/board', $this->board());
        $second = $this->board();
        $second['tasks'] = [array_merge($second['tasks'][0], ['id' => 'fresh'])];
        $second['tracks'] = [];
        $this->putJson('/api/board', $second)->assertStatus(204);

        $document = $this->getJson('/api/board')->json();
        $this->assertSame(['fresh'], array_column($document['tasks'], 'id'));
        $this->assertSame([], $document['tracks']);
    }

    public function test_boards_of_different_users_are_isolated(): void
    {
        $this->putJson('/api/board', $this->board());
        $this->postJson('/api/logout');

        $this->postJson('/api/register', ['name' => 'Влад', 'code' => '654321']);
        $document = $this->getJson('/api/board')->json();
        // Пустой сервер у нового пользователя; чужие данные не видны.
        $this->assertSame([], $document['tasks']);

        $this->putJson('/api/board', $this->board());
        $this->postJson('/api/logout');

        $this->postJson('/api/login', ['name' => 'Ася', 'code' => '123456']);
        $asias = $this->getJson('/api/board')->json();
        $this->assertSame(['t1', 't2'], array_column($asias['tasks'], 'id'));
        // Сидовые 'default' треки двух пользователей не конфликтуют.
        $this->assertContains('default', array_column($asias['tracks'], 'id'));
    }

    public function test_invalid_documents_are_rejected(): void
    {
        $base = $this->board();

        $wrongVersion = $base;
        $wrongVersion['version'] = 3;
        $this->putJson('/api/board', $wrongVersion)->assertStatus(422);

        $missingTitle = $base;
        unset($missingTitle['tasks'][0]['title']);
        $this->putJson('/api/board', $missingTitle)->assertStatus(422);

        $badStatus = $base;
        $badStatus['tasks'][0]['status'] = 'Frozen';
        $this->putJson('/api/board', $badStatus)->assertStatus(422);

        $badPriority = $base;
        $badPriority['tasks'][0]['priority'] = 'ultra';
        $this->putJson('/api/board', $badPriority)->assertStatus(422);

        $duplicateTask = $base;
        $duplicateTask['tasks'][1]['id'] = 't1';
        $this->putJson('/api/board', $duplicateTask)->assertStatus(422);

        $duplicateTag = $base;
        $duplicateTag['tags'][1]['name'] = 'СРОЧНОЕ';
        $this->putJson('/api/board', $duplicateTag)->assertStatus(422);

        $trackWithoutName = $base;
        unset($trackWithoutName['tracks'][0]['name']);
        $this->putJson('/api/board', $trackWithoutName)->assertStatus(422);

        $tasksNotArray = $base;
        $tasksNotArray['tasks'] = 'nope';
        $this->putJson('/api/board', $tasksNotArray)->assertStatus(422);
    }

    public function test_board_requires_auth(): void
    {
        $this->postJson('/api/logout');
        $this->getJson('/api/board')->assertUnauthorized();
        $this->putJson('/api/board', $this->board())->assertUnauthorized();
    }
}
