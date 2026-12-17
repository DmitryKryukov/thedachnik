<?php

namespace Tests\Feature;

use App\Services\Mcp\TaskSearch;
use Tests\ApiTestCase;

/**
 * Контракт языка поиска задач: общий фикстурный файл tests/fixtures/search.json
 * выполняется и здесь (порт TaskSearch), и во фронте (модульный тест).
 */
class TaskSearchContractTest extends ApiTestCase
{
    /** @return array<string, mixed> */
    private function fixture(): array
    {
        return json_decode((string) file_get_contents(base_path('../tests/fixtures/search.json')), true);
    }

    public function test_search_cases_match_both_sides_contract(): void
    {
        $fixture = $this->fixture();
        $labels = $fixture['labels'];
        $this->assertNotEmpty($fixture['cases']);

        foreach ($fixture['cases'] as $case) {
            $names = [];
            foreach ($case['assignees'] ?? [] as $assignee) {
                $names[(string) $assignee['id']] = (string) $assignee['name'];
            }
            $this->assertSame(
                $case['matches'],
                TaskSearch::matches($case['task'], $case['query'], $labels, $names),
                $case['name'],
            );
        }
    }
}
