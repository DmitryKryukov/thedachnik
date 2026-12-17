<?php

namespace Tests\Feature;

use App\Models\User;
use Tests\ApiTestCase;

/**
 * Инструменты MCP: каждая группа вызывается через реальный транспорт POST
 * /mcp, результаты сверяются с документом реестра и журналом операций.
 */
class McpToolsTest extends ApiTestCase
{
    private string $token = '';

    protected function setUp(): void
    {
        parent::setUp();
        $this->postJson('/api/register', ['name' => 'Ася', 'code' => '123456']);
        $this->token = (string) $this->postJson('/api/mcp-tokens', ['readOnly' => false, 'allowDestructive' => true, 'name' => 'Тест'])->json('secret');
        $this->putJson('/api/board', $this->document())->assertOk();
    }

    /** @param array<string, mixed> $args */
    private function tool(string $name, array $args = [], ?bool $expectError = null): array
    {
        if (in_array($name, ['column_strip', 'column_archive', 'column_move_tasks', 'column_archive_tasks', 'column_sort'], true)) {
            $args += ['expected_revision' => $this->getJson('/api/board')->json('rev')];
        }
        $response = $this->withHeaders(['Authorization' => "Bearer {$this->token}"])->postJson('/mcp', [
            'jsonrpc' => '2.0',
            'id' => 1,
            'method' => 'tools/call',
            'params' => ['name' => $name, 'arguments' => (object) $args],
        ]);
        $response->assertOk();
        if ($expectError === true) {
            $this->assertTrue($response->json('result.isError'), "expected error from $name");
        } elseif ($expectError === false) {
            $this->assertFalse($response->json('result.isError'), "unexpected error from $name: ".$response->json('result.content.0.text'));
        }

        return $response->json('result.structuredContent')
            ?? json_decode((string) $response->json('result.content.0.text'), true);
    }

    /** @return array<string, mixed> */
    private function board(): array
    {
        return $this->getJson('/api/board')->json('boards.0');
    }

    /** @return array<string, mixed> */
    private function document(): array
    {
        return [
            'version' => 5,
            'activeBoardId' => 'b1',
            'boards' => [[
                'id' => 'b1',
                'name' => 'Задачи',
                'icon' => 'task-list',
                'tracks' => [
                    ['id' => 'tr1', 'name' => 'Огород'],
                    ['id' => 'tr2', 'name' => 'Дом', 'completeOnMove' => true],
                    ['id' => 'sep1', 'name' => '—', 'separator' => true],
                ],
                'tasks' => [
                    ['id' => 't1', 'title' => 'Полить грядки', 'description' => 'тёплой водой', 'status' => 'Open', 'createdAt' => '2026-01-01T00:00:00.000Z', 'trackId' => 'tr1', 'priority' => 'major', 'type' => 'Баг', 'tags' => ['огород'], 'assignees' => ['asya']],
                    ['id' => 't2', 'title' => 'Закрыть теплицу', 'description' => '', 'status' => 'Open', 'createdAt' => '2026-01-02T00:00:00.000Z', 'trackId' => 'tr1'],
                    ['id' => 't3', 'title' => 'Купить семена', 'description' => '', 'status' => 'Closed', 'createdAt' => '2026-01-03T00:00:00.000Z', 'trackId' => 'tr2', 'archived' => true],
                    ['id' => 't4', 'title' => 'Отчёт по урожаю', 'description' => '', 'status' => 'Open', 'createdAt' => '2026-01-04T00:00:00.000Z', 'trackId' => 'tr2', 'tags' => ['лето'], 'assignees' => ['vlad']],
                ],
                'tags' => [
                    ['name' => 'огород', 'completeOnAdd' => true],
                    ['name' => 'лето'],
                ],
                'types' => [
                    ['name' => 'Баг'],
                ],
                'assignees' => [
                    ['id' => 'asya', 'name' => 'Ася'],
                    ['id' => 'vlad', 'name' => 'Влад'],
                ],
                'selections' => [
                    ['id' => 's1', 'name' => 'Спринт', 'icon' => 'sprint', 'taskIds' => ['t1']],
                ],
            ]],
        ];
    }

    public function test_board_list_summary_and_export(): void
    {
        $list = $this->tool('board_list');
        $this->assertSame('b1', $list['boards'][0]['id']);
        $this->assertSame(3, $list['boards'][0]['tasks']);
        $this->assertSame(3, $list['boards'][0]['open']);

        $summary = $this->tool('board_summary', ['board' => 'b1']);
        $this->assertSame(3, $summary['counters']['open']);
        $this->assertSame(0, $summary['counters']['closed']);
        $this->assertSame(1, $summary['counters']['archived']);
        $this->assertCount(4, $summary['columns']['track'], 'три трека плюс секция «Без …»');
        $this->assertSame('Спринт', $summary['selections'][0]['name']);

        $export = $this->tool('board_export', ['board' => 'b1']);
        $this->assertSame(5, $export['version']);
        $this->assertCount(4, $export['tasks']);
        $this->assertSame('Задачи', $export['meta']['name']);

        $fragment = $this->tool('board_export', ['board' => 'b1', 'task' => 't1']);
        $this->assertSame('task', $fragment['fragment']);
        $this->assertCount(1, $fragment['tasks']);
        $this->assertSame(['огород'], array_column($fragment['tags'], 'name'));
    }

    public function test_task_create_ensures_entities_and_journals(): void
    {
        $created = $this->tool('task_create', [
            'board' => 'b1',
            'title' => '  Высадить рассаду  ',
            'description' => 'в теплицу',
            'track' => 'Огород',
            'type' => 'Идея',
            'tags' => ['рассада', 'лето'],
            'assignees' => ['Ася'],
            'priority' => 'minor',
            'position' => 'end',
            'selection' => 'Спринт',
            'id' => 't-new',
        ], expectError: false);
        $this->assertSame('Высадить рассаду', $created['task']['title']);
        $this->assertNotNull($created['task']['key']);

        $board = $this->board();
        $ids = array_column($board['tasks'], 'id');
        $this->assertSame(['t1', 't2', 't-new', 't3', 't4'], $ids, 'position end — в конец секции трека');
        // Сироты значений недопустимы: теги и тип получили сущности.
        $tags = array_column($board['tags'], 'name');
        $this->assertContains('рассада', $tags);
        $this->assertContains('Идея', array_column($board['types'], 'name'));
        $this->assertSame(['рассада', 'лето'], $board['tasks'][2]['tags']);
        $this->assertSame(['t1', 't-new'], $board['selections'][0]['taskIds']);

        $this->getJson('/api/board/ops?since=0')->assertJsonPath('full', true);
        $ops = $this->getJson('/api/board/ops?since=1')->json('ops');
        $this->assertSame('doc.patch', $ops[0]['type']);
        $taskUpserts = array_values(array_filter($ops[0]['patch']['upserts'], fn (array $upsert) => $upsert['kind'] === 'task'));
        $this->assertMatchesRegularExpression('/^[A-Z]{2,3}\d*-\d+$/', (string) $taskUpserts[0]['fields']['key'], 'новая задача обогащается ключом deep link');
    }

    public function test_task_list_filters_search_and_pagination(): void
    {
        $all = $this->tool('task_list', ['board' => 'b1']);
        $this->assertSame(3, $all['total']);

        $open = $this->tool('task_list', ['board' => 'b1', 'status' => 'Open']);
        $this->assertSame(3, $open['total']);

        $archived = $this->tool('task_list', ['board' => 'b1', 'archived' => true]);
        $this->assertSame(1, $archived['total']);
        $this->assertSame('t3', $archived['items'][0]['id']);

        $byTag = $this->tool('task_list', ['board' => 'b1', 'tag' => 'огород']);
        $this->assertSame(['t1'], array_column($byTag['items'], 'id'));

        $none = $this->tool('task_list', ['board' => 'b1', 'tag' => '@none']);
        $this->assertSame(['t2'], array_column($none['items'], 'id'));

        $selection = $this->tool('task_list', ['board' => 'b1', 'selection' => 'Спринт']);
        $this->assertSame(['t1'], array_column($selection['items'], 'id'));

        $search = $this->tool('task_list', ['board' => 'b1', 'query' => 'теплицу|грядки']);
        $this->assertSame(2, $search['total']);

        $paged = $this->tool('task_list', ['board' => 'b1', 'limit' => 1, 'offset' => 1]);
        $this->assertSame(3, $paged['total']);
        $this->assertSame(['t2'], array_column($paged['items'], 'id'));
    }

    public function test_task_update_clears_fields_and_complete_on_move(): void
    {
        $updated = $this->tool('task_update', [
            'board' => 'b1',
            'task' => 't1',
            'type' => null,
            'tags' => [],
            'title' => ' Полить грядки дважды ',
        ], expectError: false);
        $this->assertSame('Полить грядки дважды', $updated['task']['title']);
        $this->assertNull($updated['task']['type']);
        $this->assertSame([], $updated['task']['tags']);

        // Перенос в трек с completeOnMove закрывает задачу и ставит её сверху.
        $moved = $this->tool('task_update', ['board' => 'b1', 'task' => 't2', 'track' => 'Дом'], expectError: false);
        $this->assertSame('Closed', $moved['task']['status']);
        $board = $this->board();
        $tr2 = array_values(array_filter($board['tasks'], fn (array $task) => $task['trackId'] === 'tr2' && empty($task['archived'])));
        $this->assertSame('t2', $tr2[0]['id']);
    }

    public function test_task_append_description(): void
    {
        $result = $this->tool('task_append_description', ['board' => 'b1', 'task' => 't2', 'text' => '## План'], expectError: false);
        $this->assertSame('## План', $result['task']['description']);
        $second = $this->tool('task_append_description', ['board' => 'b1', 'task' => 't2', 'text' => '- первый'], expectError: false);
        $this->assertSame("## План\n\n- первый", $second['task']['description']);
    }

    public function test_task_move_adds_values_and_applies_automation(): void
    {
        // Добавление тега с completeOnAdd закрывает задачу (автоматика UI).
        $moved = $this->tool('task_move', ['board' => 'b1', 'task' => 't2', 'tag' => 'огород'], expectError: false);
        $this->assertSame('Closed', $moved['task']['status']);
        $this->assertSame(['огород'], $moved['task']['tags']);

        $withAssignee = $this->tool('task_move', ['board' => 'b1', 'task' => 't2', 'assignee' => 'Ася'], expectError: false);
        $this->assertSame(['asya'], array_column($withAssignee['task']['assignees'], 'id'));

        // Добавление значения без позиционирования: порядок не меняется.
        $board = $this->board();
        $this->assertSame('t1', $board['tasks'][0]['id']);
        $this->assertSame('t2', $board['tasks'][1]['id']);
    }

    public function test_task_duplicate_and_merge(): void
    {
        $duplicate = $this->tool('task_duplicate', ['board' => 'b1', 'task' => 't2', 'mark_copy' => true, 'id' => 't-copy'], expectError: false);
        $this->assertSame('Закрыть теплицу (копия)', $duplicate['task']['title']);
        $board = $this->board();
        $ids = array_column($board['tasks'], 'id');
        $this->assertSame('t-copy', $ids[2], 'копия встаёт следом за оригиналом');
        $this->assertNotNull($board['tasks'][2]['key']);
        $this->assertNotSame($board['tasks'][1]['key'], $board['tasks'][2]['key'], 'у копии свой ключ deep link');

        $merged = $this->tool('task_merge', ['board' => 'b1', 'source' => 't-copy', 'target' => 't1'], expectError: false);
        $this->assertSame('Полить грядки / Закрыть теплицу (копия)', $merged['task']['title']);
        $this->assertSame('тёплой водой', $merged['task']['description']);
        $this->assertSame('major', $merged['task']['priority']);
        $board = $this->board();
        $this->assertNotContains('t-copy', array_column($board['tasks'], 'id'));
    }

    public function test_task_merge_joins_descriptions_with_separator(): void
    {
        $this->tool('task_update', ['board' => 'b1', 'task' => 't2', 'description' => 'холодной'], expectError: false);
        $merged = $this->tool('task_merge', ['board' => 'b1', 'source' => 't2', 'target' => 't1'], expectError: false);
        $this->assertSame("тёплой водой\n\n———\n\nхолодной", $merged['task']['description']);
    }

    public function test_task_archive(): void
    {
        $this->tool('task_archive', ['board' => 'b1', 'task' => 't1'], expectError: false);
        $this->assertSame(2, $this->tool('task_list', ['board' => 'b1'])['total']);
    }

    public function test_column_create_separator_and_unique_names(): void
    {
        $created = $this->tool('column_create', ['board' => 'b1', 'cut' => 'tag', 'name' => 'лето'], expectError: false);
        $this->assertSame('лето 2', $created['column']['name'], 'коллизия имени получает числитель');

        $separator = $this->tool('column_create', ['board' => 'b1', 'cut' => 'track', 'name' => '--'], expectError: false);
        $this->assertTrue($separator['column']['separator']);

        $flag = $this->tool('column_create', ['board' => 'b1', 'cut' => 'track', 'name' => 'Полив', 'complete_on_move' => true], expectError: false);
        $this->assertTrue($flag['column']['completeOnMove']);
    }

    public function test_track_none_semantics(): void
    {
        // Доска без треков: задачи живут в секции «Без …» и находятся фильтром.
        $this->tool('board_create', ['name' => 'Без треков', 'id' => 'b2'], expectError: false);
        $this->tool('task_create', ['board' => 'b2', 'title' => 'Вне треков', 'id' => 't9'], expectError: false);
        $found = $this->tool('task_list', ['board' => 'b2', 'track' => '@none'], expectError: false);
        $this->assertSame(['t9'], array_column($found['items'], 'id'), 'task_list track=@none находит безтрековые');
        $summary = $this->tool('board_summary', ['board' => 'b2'], expectError: false);
        $this->assertSame(1, end($summary['columns']['track'])['tasks'], 'сводка считает секцию «Без трека»');

        // Доска с треками: цель @none у трека запрещена (задачи стали бы невидимы).
        $this->tool('column_move_tasks', ['board' => 'b1', 'cut' => 'track', 'from' => 'Огород', 'to' => '@none', 'mode' => 'move'], expectError: true);
    }

    public function test_column_rename_updates_task_values(): void
    {
        $this->tool('column_update', ['board' => 'b1', 'cut' => 'tag', 'column' => 'лето', 'name' => 'осень'], expectError: false);
        $board = $this->board();
        $this->assertSame(['осень'], $board['tasks'][3]['tags'], 'значения задач следуют за переименованием');

        // Правка меты и очистка цвета: null — легальное «поле убрано».
        $this->tool('column_update', ['board' => 'b1', 'cut' => 'track', 'column' => 'Огород', 'color' => 'violet'], expectError: false);
        $this->assertSame('violet', $this->board()['tracks'][0]['color']);
        $this->tool('column_update', ['board' => 'b1', 'cut' => 'track', 'column' => 'Огород', 'color' => null], expectError: false);
        $this->assertArrayNotHasKey('color', $this->board()['tracks'][0], 'color: null снимает заливку');

        $this->tool('column_update', ['board' => 'b1', 'cut' => 'track', 'column' => 'Огород', 'complete_on_move' => true], expectError: false);
        $summary = $this->tool('board_summary', ['board' => 'b1'], expectError: false);
        $this->assertTrue($summary['columns']['track'][0]['completeOnMove'] ?? false, 'флаги автоматики видны в сводке');
    }

    public function test_column_strip_archive_and_move_tasks(): void
    {
        $stripped = $this->tool('column_strip', ['board' => 'b1', 'cut' => 'tag', 'column' => 'огород'], expectError: false);
        $this->assertSame(1, $stripped['tasks']);
        $board = $this->board();
        $this->assertEmpty($board['tasks'][0]['tags'] ?? null, 'тег снят со всех задач');

        $archived = $this->tool('column_archive', ['board' => 'b1', 'cut' => 'assignee', 'column' => 'Ася'], expectError: false);
        $this->assertSame(1, $archived['strippedTasks'], 'архив исполнителя снимает его с задач');
        $board = $this->board();
        $this->assertTrue($board['assignees'][0]['archived']);

        $moved = $this->tool('column_move_tasks', ['board' => 'b1', 'cut' => 'track', 'from' => 'Огород', 'to' => 'Дом'], expectError: false);
        $this->assertSame(2, $moved['tasks']);
        $board = $this->board();
        $byId = array_column($board['tasks'], null, 'id');
        $this->assertSame('tr2', $byId['t1']['trackId'], 'перенесённые встают в начало трека-цели');
        $this->assertSame('Open', $byId['t1']['status'], '«Перенести задачи» не трогает статус');
    }

    public function test_column_sort_and_archive_tasks(): void
    {
        $this->tool('column_sort', ['board' => 'b1', 'cut' => 'track', 'column' => 'Огород', 'sort' => 'old'], expectError: false);
        $board = $this->board();
        $this->assertSame(['t1', 't2'], array_slice(array_column($board['tasks'], 'id'), 0, 2), 'old: было уже по порядку');

        $this->tool('column_sort', ['board' => 'b1', 'cut' => 'track', 'column' => 'Огород', 'sort' => 'new'], expectError: false);
        $board = $this->board();
        $this->assertSame(['t2', 't1'], array_slice(array_column($board['tasks'], 'id'), 0, 2));

        $this->tool('column_archive_tasks', ['board' => 'b1', 'cut' => 'track', 'column' => 'Огород'], expectError: false);
        $this->assertSame(0, $this->tool('task_list', ['board' => 'b1', 'track' => 'Огород'])['total']);
    }

    public function test_column_delete_guard(): void
    {
        $this->tool('column_delete', ['board' => 'b1', 'cut' => 'tag', 'column' => 'огород'], expectError: true);
        $this->tool('column_strip', ['board' => 'b1', 'cut' => 'tag', 'column' => 'огород'], expectError: false);
        $this->tool('column_delete', ['board' => 'b1', 'cut' => 'tag', 'column' => 'огород'], expectError: false);
        $this->assertNotContains('огород', array_column($this->board()['tags'], 'name'));
    }

    public function test_column_duplicate_modes(): void
    {
        $copy = $this->tool('column_duplicate', ['board' => 'b1', 'cut' => 'track', 'column' => 'Огород', 'with_tasks' => 'copy', 'id' => 'tr-copy'], expectError: false);
        $this->assertSame('Огород копия', $copy['column']['name']);
        $this->assertSame(2, $copy['clonedTasks']);
        $board = $this->board();
        $this->assertCount(6, $board['tasks']);

        $shortcut = $this->tool('column_duplicate', ['board' => 'b1', 'cut' => 'tag', 'column' => 'огород', 'with_tasks' => 'add_value', 'name' => 'дубль'], expectError: false);
        $board = $this->board();
        $this->assertContains('дубль', $board['tasks'][0]['tags'], 'задачи получают значение-копию');
    }

    public function test_selection_lifecycle(): void
    {
        $created = $this->tool('selection_create', ['board' => 'b1', 'name' => 'Волна 2', 'id' => 's2'], expectError: false);
        $this->assertSame('sprint', $created['selection']['icon']);

        $this->tool('selection_add_task', ['board' => 'b1', 'selection' => 's2', 'task' => 't2'], expectError: false);
        $this->tool('selection_add_task', ['board' => 'b1', 'selection' => 's2', 'task' => 't1', 'position' => 'start'], expectError: false);
        $board = $this->board();
        $s2 = array_values(array_filter($board['selections'], fn (array $s) => $s['id'] === 's2'));
        $this->assertSame(['t1', 't2'], $s2[0]['taskIds']);

        $this->tool('selection_reorder_tasks', ['board' => 'b1', 'selection' => 's2', 'task_ids' => ['t2', 't1']], expectError: false);
        $this->tool('selection_remove_task', ['board' => 'b1', 'selection' => 's2', 'task' => 't1'], expectError: false);
        $board = $this->board();
        $s2 = array_values(array_filter($board['selections'], fn (array $s) => $s['id'] === 's2'));
        $this->assertSame(['t2'], $s2[0]['taskIds']);

        $this->tool('selection_delete', ['board' => 'b1', 'selection' => 'Волна 2'], expectError: false);
        $this->assertCount(1, $this->board()['selections']);
    }

    public function test_task_aggregate(): void
    {
        $byTag = $this->tool('task_aggregate', ['board' => 'b1', 'group_by' => 'tag']);
        $this->assertSame(3, $byTag['total']);
        $groups = array_column($byTag['groups'], null, 'value');
        $this->assertSame(1, $groups['огород']['open']);
        $this->assertSame(1, $groups['@none']['tasks']);

        $byAssignee = $this->tool('task_aggregate', ['board' => 'b1', 'group_by' => 'assignee']);
        $groups = array_column($byAssignee['groups'], null, 'value');
        $this->assertSame('Ася', $groups['asya']['label']);

        $filtered = $this->tool('task_aggregate', ['board' => 'b1', 'group_by' => 'status', 'track' => 'Дом']);
        $this->assertSame(1, $filtered['total']);
    }

    public function test_dry_run_changes_nothing(): void
    {
        $before = $this->getJson('/api/board')->json();
        $result = $this->tool('task_archive', ['board' => 'b1', 'task' => 't1', 'dry_run' => true], expectError: false);
        $this->assertTrue($result['dryRun']);
        $this->assertTrue($result['changed']);
        $this->assertNull($result['revision']);
        $this->assertSame($before, $this->getJson('/api/board')->json());
    }

    public function test_board_archive_all_and_delete_archive(): void
    {
        $before = $this->board();
        $open = count(array_filter($before['tasks'], fn (array $task) => empty($task['archived'])));

        $sim = $this->tool('board_archive_all', ['board' => 'b1', 'dry_run' => true], expectError: false);
        $this->assertTrue($sim['dryRun']);
        $this->assertNull($sim['revision']);
        $this->assertSame($open, $sim['diff']['archivedTasks']['count'], 'dry_run архивации показывает дифф');
        $this->assertSame($before, $this->board(), 'симуляция ничего не меняет');

        $result = $this->tool('board_archive_all', ['board' => 'b1', 'expected_revision' => $sim['baseRevision']], expectError: false);
        $this->assertSame($sim['diff'], $result['diff'], 'дифф dry_run и боевого ответа совпадает');
        $board = $this->board();
        $this->assertCount(0, array_filter($board['tasks'], fn (array $task) => empty($task['archived'])));
        $this->assertCount(0, array_filter($board['tags'], fn (array $tag) => empty($tag['archived'])));

        $purge = $this->tool('board_delete_archive', ['board' => 'b1', 'expected_revision' => $result['revision']], expectError: false);
        $this->assertSame(count($board['tasks']), $purge['diff']['deletedTasks']['count'], 'дифф чистки считает архивные');
        $this->assertNotSame([], $purge['diff']['strippedValues']['tag'], 'снимаемые значения показаны');
        $board = $this->board();
        $this->assertSame([], $board['tasks']);
        $this->assertSame([], $board['tags']);
        $this->assertSame([], $board['selections'][0]['taskIds'], 'выборки чистятся от удалённых задач');
        $this->assertSame('Спринт', $board['selections'][0]['name']);
    }

    public function test_board_create_activate_and_delete(): void
    {
        $created = $this->tool('board_create', ['name' => 'Идеи', 'id' => 'b2'], expectError: false);
        $this->assertSame('Идеи', $created['board']['name']);

        $this->tool('board_update', ['board' => 'b2', 'name' => 'Идеи 2027', 'set_active' => true], expectError: false);
        // Assert по свежей строке БД: guard тестов кэширует модель юзера между
        // запросами одного теста (в проде запрос = свежая выборка).
        $this->assertSame('b2', (string) User::first()->active_board_id);

        $this->tool('board_delete', ['board' => 'b2', 'expected_revision' => $this->getJson('/api/board')->json('rev')], expectError: false);
        $this->assertCount(1, $this->getJson('/api/board')->json('boards'));
        $this->tool('board_delete', ['board' => 'b1', 'expected_revision' => $this->getJson('/api/board')->json('rev')], expectError: true);
    }
}
