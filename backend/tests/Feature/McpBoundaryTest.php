<?php

namespace Tests\Feature;

use App\Models\McpToken;
use App\Services\Mcp\McpServer;
use App\Services\Mcp\McpToolset;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class McpBoundaryTest extends TestCase
{
    use RefreshDatabase;

    private string $secret;

    private array $document;

    protected function setUp(): void
    {
        parent::setUp();
        $this->postJson('/api/register', ['name' => 'Маша', 'code' => '123456'])->assertCreated();
        $board = json_decode(file_get_contents(base_path('../tests/fixtures/mcp-ops.json')), true)['cases'][1]['board'];
        $this->document = ['version' => 5, 'activeBoardId' => 'a', 'boards' => [
            ['id' => 'a', 'name' => 'Личная'] + $board, ['id' => 'b', 'name' => 'Вторая'] + $board,
        ]];
        $this->putJson('/api/board', $this->document)->assertOk();
        $this->secret = $this->issue(['readOnly' => false]);
    }

    private function issue(array $data = []): string
    {
        return $this->postJson('/api/mcp-tokens', ['name' => 'Token'] + $data)->assertCreated()->json('secret');
    }

    private function rpc(array $message, array $headers = []): TestResponse
    {
        return $this->postJson('/mcp', $message, $headers + ['Authorization' => 'Bearer '.$this->secret]);
    }

    private function tool(string $name, array $args = []): TestResponse
    {
        return $this->rpc(['jsonrpc' => '2.0', 'id' => 1, 'method' => 'tools/call', 'params' => ['name' => $name, 'arguments' => (object) $args]])->assertOk();
    }

    private function error(string $name, array $args, string $expected): void
    {
        $reply = $this->tool($name, $args)->assertJsonPath('result.isError', true);
        $this->assertSame($expected, json_decode($reply->json('result.content.0.text'), true)['message']);
    }

    public function test_default_scope_and_all_writes_on_read_only_token(): void
    {
        $this->secret = $this->issue();
        $token = McpToken::latest('id')->firstOrFail();
        $this->assertTrue($token->read_only);
        $this->assertFalse($token->allow_destructive);
        $this->assertTrue($token->expires_at->isSameDay(now()->addDays(30)));
        $writes = 0;
        foreach (app(McpToolset::class)->definitions() as $tool) {
            if (! $tool['annotations']['readOnlyHint']) {
                $this->error($tool['name'], [], 'read_only_token');
                $writes++;
            }
        }
        $this->assertSame(28, $writes);
        $this->assertDatabaseCount('board_ops', 0);
        $this->travel(31)->days();
        $this->rpc(['jsonrpc' => '2.0', 'id' => 1, 'method' => 'ping'])->assertUnauthorized();
    }

    public function test_invalid_grants_and_scope_for_reads_writes_and_previews(): void
    {
        foreach ([['boardIds' => []], ['boardIds' => ['missing']], ['readOnly' => 'false'], ['allowDestructive' => true], ['expiresInDays' => 0]] as $args) {
            $this->postJson('/api/mcp-tokens', $args + ['name' => 'No'])->assertUnprocessable();
        }
        $this->secret = $this->issue(['boardIds' => ['a'], 'readOnly' => false]);
        $this->tool('board_list')->assertJsonCount(1, 'result.structuredContent.boards')->assertJsonPath('result.structuredContent.boards.0.id', 'a');
        $this->error('board_summary', ['board' => 'b'], 'board_not_found');
        $this->error('board_update', ['board' => 'b', 'name' => 'Скрытая', 'dry_run' => true], 'board_not_found');
        $this->error('board_create', [], 'permission_denied');
        $this->error('board_delete_archive', ['board' => 'a'], 'permission_denied');
        $this->tool('board_update', ['board' => 'a', 'name' => 'Моя'])->assertJsonPath('result.structuredContent.changed', true);
        $this->getJson('/api/board')->assertJsonPath('boards.1.name', 'Вторая');
    }

    public function test_same_board_and_task_ids_for_two_owners(): void
    {
        $this->postJson('/api/logout')->assertNoContent();
        $this->postJson('/api/register', ['name' => 'Саша', 'code' => '123456'])->assertCreated();
        $this->putJson('/api/board', $this->document)->assertOk();
        $other = $this->issue();
        $this->tool('task_update', ['board' => 'a', 'task' => 't1', 'title' => 'Приватно'])->assertJsonPath('result.isError', false);
        $this->secret = $other;
        $this->tool('task_get', ['board' => 'a', 'task' => 't1'])->assertJsonPath('result.structuredContent.task.title', 'Полить грядки');
        $this->getJson('/api/board')->assertJsonPath('rev', 1);
    }

    public function test_retry_and_audit_without_content(): void
    {
        Log::spy();
        $args = ['id' => 'new', 'operation_id' => 'retry-1'];
        $first = $this->tool('board_create', $args)->json('result.structuredContent');
        $this->tool('task_create', ['board' => 'new', 'title' => 'Секретная строка']);
        $this->assertSame($first, $this->tool('board_create', array_reverse($args, true))->json('result.structuredContent'));
        $this->error('board_create', ['name' => 'Иное'] + $args, 'operation_conflict');
        $this->getJson('/api/board')->assertJsonPath('rev', 3)->assertJsonPath('boards.2.tasks.0.title', 'Секретная строка');
        $this->assertDatabaseCount('mcp_receipts', 1);
        Log::shouldHaveReceived('info')->with('mcp.tool', [
            'token_id' => McpToken::first()->id, 'tool' => 'task_create', 'outcome' => 'success', 'revision' => 3,
        ])->once();
    }

    public function test_preview_includes_profile_and_stale_bulk_changes_are_refused(): void
    {
        $this->secret = $this->issue(['readOnly' => false, 'allowDestructive' => true]);
        $this->tool('board_update', ['board' => 'b', 'set_active' => true, 'dry_run' => true])
            ->assertJsonPath('result.structuredContent.changed', true)->assertJsonPath('result.structuredContent.revision', null);
        $this->getJson('/api/board')->assertJsonPath('activeBoardId', 'a');
        $this->error('board_delete', ['board' => 'b'], 'preview_required');
        $this->tool('board_delete', ['board' => 'b', 'dry_run' => true])->assertJsonPath('result.structuredContent.baseRevision', 1)
            ->assertJsonPath('result.structuredContent.patch.deletes.0.id', 'b');
        $this->assertDatabaseCount('board_ops', 0);
        $this->tool('board_update', ['board' => 'b', 'name' => 'Новое', 'set_active' => true])->assertJsonPath('result.isError', false);
        $this->error('board_delete', ['board' => 'b', 'expected_revision' => 1], 'revision_conflict');
        $this->getJson('/api/board')->assertJsonCount(2, 'boards')->assertJsonPath('activeBoardId', 'b');
    }

    public function test_protocol_envelope_rejects_invalid_ids_and_batches_before_dispatch(): void
    {
        $message = ['jsonrpc' => '2.0', 'method' => 'tools/call', 'params' => ['name' => 'board_create', 'arguments' => ['name' => 'Новая']]];
        foreach ([$message, [$message + ['id' => 1]], $message + ['id' => null], $message + ['id' => false], $message + ['id' => ['nested']]] as $input) {
            $this->rpc($input)->assertJsonPath('error.code', -32600);
        }
        $server = app(McpServer::class);
        $this->assertSame(-32700, json_decode($server->handleRaw('{'), true)['error']['code']);
        $this->assertSame(-32600, json_decode($server->handleRaw('true'), true)['error']['code']);
        $this->assertDatabaseCount('board_ops', 0);
        $list = $this->rpc(['jsonrpc' => '2.0', 'id' => 0, 'method' => 'tools/list']);
        $tools = array_column(json_decode($list->getContent())->result->tools, null, 'name');
        $this->assertIsObject($tools['board_list']->inputSchema->properties);
        $this->assertTrue($tools['task_update']->annotations->destructiveHint);
        $this->assertTrue($tools['column_archive_tasks']->annotations->destructiveHint);
    }

    public function test_headers_and_message_size_before_authentication(): void
    {
        config(['app.url' => 'https://example.test/subpath']);
        $ping = ['jsonrpc' => '2.0', 'id' => 0, 'method' => 'ping'];
        $this->rpc($ping, ['Origin' => 'https://example.test.other'])->assertForbidden();
        $this->rpc($ping, ['Origin' => 'null'])->assertForbidden();
        $this->rpc($ping, ['MCP-Protocol-Version' => 'unknown'])->assertBadRequest();
        $this->rpc($ping + ['padding' => str_repeat('x', McpServer::MAX_BYTES)])->assertStatus(413);
        $this->assertNull(McpToken::first()->last_used_at);
        $this->rpc($ping, ['Origin' => 'https://example.test', 'MCP-Protocol-Version' => '2025-06-18'])->assertOk();
        $this->rpc($ping)->assertOk();
    }

    public function test_ip_throttle_counts_rejected_requests_before_token_access(): void
    {
        $message = ['jsonrpc' => '2.0', 'id' => 1, 'method' => 'ping'];
        for ($i = 0; $i < 120; $i++) {
            $this->postJson('/mcp', $message)->assertUnauthorized();
        }
        $this->rpc($message)->assertTooManyRequests();
        $this->assertNull(McpToken::first()->last_used_at);
    }

    public function test_tool_budgets_for_token_and_owner(): void
    {
        $token = McpToken::firstOrFail();
        RateLimiter::increment("mcp-token:{$token->id}", 60, 231);
        $this->error('board_export', ['board' => 'a'], 'rate_limited');
        $this->secret = $this->issue();
        RateLimiter::increment("mcp-owner:{$token->user_id}", 60, 480);
        $this->error('board_list', [], 'rate_limited');
    }

    public function test_validation_never_commits_partial_data(): void
    {
        foreach ([
            ['selection_reorder_tasks', ['selection' => 's1']],
            ['selection_reorder_tasks', ['selection' => 's1', 'task_ids' => ['t1', 't1']]],
            ['task_update', ['task' => 't1', 'priority' => 'urgent']],
            ['task_update', ['task' => 't1', 'tags' => [true]]],
            ['board_update', ['set_active' => 'yes', 'name' => 'Новая']],
            ['board_update', ['name' => '   ']], ['board_update', ['color' => 'bad']],
            ['board_update', ['icon' => 'bad']], ['board_update', ['name' => str_repeat('x', 192)]],
            ['board_update', ['unknown' => true]], ['column_duplicate', ['cut' => 'track', 'column' => 'tr1', 'index' => '1']],
            ['board_export', ['cut' => 'tag']],
        ] as [$tool,$args]) {
            $this->error($tool, $args + ['board' => 'a'], 'invalid_argument');
        }
        $this->getJson('/api/board')->assertJsonPath('rev', 1)->assertJsonPath('boards.0.name', 'Личная');
        $this->assertDatabaseCount('board_ops', 0);
    }

    public function test_preview_and_execution_share_the_final_board_validation(): void
    {
        $args = ['board' => 'a', 'cut' => 'track', 'name' => str_repeat('Д', 191)];
        $this->tool('column_create', $args + ['id' => 'long'])->assertJsonPath('result.isError', false);
        foreach ([true, false] as $preview) {
            // Суффикс копии выводит допустимое исходное имя за предел хранения.
            $this->error('column_duplicate', ['board' => 'a', 'cut' => 'track', 'column' => 'long', 'dry_run' => $preview], 'board_invalid');
            $this->error('task_create', ['board' => 'a', 'title' => 'Тест', 'track' => 'tr1', 'created_at' => 'tomorrow', 'dry_run' => $preview], 'invalid_argument');
        }
        $this->assertDatabaseCount('board_ops', 1);
        $this->getJson('/api/board')->assertJsonPath('rev', 2);
    }

    public function test_expired_receipt_and_revocation(): void
    {
        $args = ['board' => 'a', 'task' => 't1', 'text' => 'Только один раз', 'operation_id' => 'append-key'];
        $this->tool('task_append_description', $args)->assertJsonPath('result.structuredContent.revision', 2);
        $this->tool('task_append_description', $args)->assertJsonPath('result.structuredContent.revision', 2);
        $this->assertStringNotContainsString($args['text'], DB::table('mcp_receipts')->value('result'));
        $this->travel(25)->hours();
        $this->tool('task_append_description', $args)->assertJsonPath('result.structuredContent.revision', 3);
        $this->assertDatabaseCount('mcp_receipts', 1);
        $this->deleteJson('/api/mcp-tokens/'.McpToken::first()->id)->assertNoContent();
        $this->assertDatabaseCount('mcp_receipts', 0);
    }

    public function test_protocol_distinguishes_empty_objects_and_lists(): void
    {
        $message = ['jsonrpc' => '2.0', 'id' => 1, 'method' => 'tools/call'];
        $this->rpc($message + ['params' => ['name' => 'board_list', 'arguments' => []]])->assertJsonPath('error.code', -32602);
        $this->rpc($message + ['params' => ['name' => 'board_list', 'arguments' => (object) []]])->assertJsonPath('result.isError', false);
        $this->error('selection_reorder_tasks', ['board' => 'a', 'selection' => 's1', 'task_ids' => (object) []], 'invalid_argument');
        $this->assertDatabaseCount('board_ops', 0);
    }

    public function test_bulk_limits_reject_overflow_before_any_persistence(): void
    {
        $this->secret = $this->issue(['readOnly' => false, 'allowDestructive' => true]);
        $this->error('column_archive_tasks', ['board' => 'a', 'cut' => 'track', 'column' => 'tr1'], 'preview_required');
        $this->error('selection_reorder_tasks', ['board' => 'a', 'selection' => 's1', 'task_ids' => array_fill(0, 1001, 't1')], 'invalid_argument');
        $this->error('task_list', ['board' => 'a', 'limit' => 201], 'invalid_argument');
        $this->assertDatabaseCount('board_ops', 0);
    }

    public function test_cli_grants_are_explicit(): void
    {
        $this->artisan('mcp:token', ['user' => 'Маша'])->assertExitCode(0);
        $this->assertTrue(McpToken::latest('id')->firstOrFail()->read_only);
        $this->artisan('mcp:token', ['user' => 'Маша', '--board' => ['a'], '--days' => '7', '--write' => true, '--allow-destructive' => true])->assertExitCode(0);
        $token = McpToken::latest('id')->firstOrFail();
        $this->assertFalse($token->read_only);
        $this->assertTrue($token->allow_destructive);
        $this->assertSame(['a'], $token->board_ids);
        $this->assertTrue($token->expires_at->isSameDay(now()->addDays(7)));
        $this->artisan('mcp:token', ['user' => 'Маша', '--days' => '0'])->assertExitCode(1);
        $this->artisan('mcp:token', ['user' => 'Маша', '--board' => ['unknown']])->assertExitCode(1);
    }
}
