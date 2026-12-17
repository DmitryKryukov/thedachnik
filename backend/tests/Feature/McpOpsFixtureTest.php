<?php

namespace Tests\Feature;

use Tests\ApiTestCase;

/**
 * Контракт операций MCP: общий фикстурный файл tests/fixtures/mcp-ops.json
 * («документ до → вызов инструмента → документ после») выполняется здесь
 * реальными MCP-инструментами через POST /mcp, а фронтенд сверяет те же кейсы
 * доменными командами (frontend/tests/mcp-ops.test.ts).
 */
class McpOpsFixtureTest extends ApiTestCase
{
    private string $token = '';

    protected function setUp(): void
    {
        parent::setUp();
        $this->postJson('/api/register', ['name' => 'Ася', 'code' => '123456']);
        $this->token = (string) $this->postJson('/api/mcp-tokens', ['readOnly' => false, 'allowDestructive' => true, 'name' => 'Фикстуры'])->json('secret');
    }

    /** @return array<int, array<string, mixed>> */
    private function cases(): array
    {
        $fixture = json_decode((string) file_get_contents(base_path('../tests/fixtures/mcp-ops.json')), true);
        $this->assertNotEmpty($fixture['cases']);

        return $fixture['cases'];
    }

    /** Нормализация для сравнения: без серверных ключей, даты — по секундам. */
    private function canonicalBoard(array $board): array
    {
        $normalizeTask = function (array $task): array {
            $createdAt = (string) ($task['createdAt'] ?? '');

            return [
                'id' => (string) ($task['id'] ?? ''),
                'title' => (string) ($task['title'] ?? ''),
                'description' => (string) ($task['description'] ?? ''),
                'status' => (string) ($task['status'] ?? 'Open'),
                'createdAt' => strtotime($createdAt) ?: 0,
                'trackId' => (string) ($task['trackId'] ?? ''),
                'type' => $task['type'] ?? null,
                'priority' => $task['priority'] ?? null,
                'tags' => array_values(array_map('strval', $task['tags'] ?? [])),
                'assignees' => array_values(array_map('strval', $task['assignees'] ?? [])),
                'archived' => (bool) ($task['archived'] ?? false),
            ];
        };
        $normalizeColumn = fn (array $item, bool $withFlags = false): array => array_merge([
            'name' => (string) ($item['name'] ?? ''),
            'archived' => (bool) ($item['archived'] ?? false),
        ], $withFlags ? [] : []);

        return [
            'tracks' => array_map(fn (array $item) => $normalizeColumn($item), $board['tracks'] ?? []),
            'tasks' => array_map($normalizeTask, $board['tasks'] ?? []),
            'tags' => array_map(fn (array $item) => $normalizeColumn($item), $board['tags'] ?? []),
            'types' => array_map(fn (array $item) => $normalizeColumn($item), $board['types'] ?? []),
            'assignees' => array_map(fn (array $item) => array_merge($normalizeColumn($item), ['id' => (string) ($item['id'] ?? '')]), $board['assignees'] ?? []),
            'selections' => array_map(fn (array $selection) => [
                'id' => (string) ($selection['id'] ?? ''),
                'name' => (string) ($selection['name'] ?? ''),
                'taskIds' => array_values(array_map('strval', $selection['taskIds'] ?? [])),
            ], $board['selections'] ?? []),
        ];
    }

    public function test_fixture_cases_after_tool_calls(): void
    {
        foreach ($this->cases() as $case) {
            $this->putJson('/api/board', [
                'version' => 5,
                'activeBoardId' => 'b1',
                'boards' => [array_merge(['id' => 'b1', 'name' => 'Доска'], $case['board'])],
            ])->assertOk();

            $response = $this->withHeaders(['Authorization' => "Bearer {$this->token}"])->postJson('/mcp', [
                'jsonrpc' => '2.0',
                'id' => 1,
                'method' => 'tools/call',
                'params' => ['name' => $case['tool']['name'], 'arguments' => $case['tool']['arguments'] + ['expected_revision' => $this->getJson('/api/board')->json('rev')]],
            ]);
            $response->assertOk();
            $this->assertFalse($response->json('result.isError'), $case['name'].': '.$response->json('result.content.0.text'));

            $after = $this->getJson('/api/board')->json('boards.0');
            $this->assertSame(
                $this->canonicalBoard($case['after']),
                $this->canonicalBoard($after),
                'Контракт-кейс: '.$case['name'],
            );
        }
    }
}
