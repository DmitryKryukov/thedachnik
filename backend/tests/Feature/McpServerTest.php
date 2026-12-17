<?php

namespace Tests\Feature;

use Tests\ApiTestCase;

/**
 * MCP-протокол (JSON-RPC поверх POST /mcp): переговоры версии, список
 * инструментов, ошибки, уведомления, права read-only токена.
 */
class McpServerTest extends ApiTestCase
{
    private string $token = '';

    protected function setUp(): void
    {
        parent::setUp();
        $this->postJson('/api/register', ['name' => 'Ася', 'code' => '123456']);
        $this->token = (string) $this->postJson('/api/mcp-tokens', ['name' => 'Тест'])->json('secret');
    }

    private function rpc(array $message)
    {
        return $this->withHeaders(['Authorization' => "Bearer {$this->token}"])
            ->postJson('/mcp', $message);
    }

    public function test_requires_bearer_token(): void
    {
        $this->postJson('/mcp', ['jsonrpc' => '2.0', 'id' => 1, 'method' => 'ping'])
            ->assertStatus(401)
            ->assertJson(['message' => 'mcp_unauthorized']);
    }

    public function test_initialize_negotiates_protocol_version(): void
    {
        $response = $this->rpc([
            'jsonrpc' => '2.0', 'id' => 1, 'method' => 'initialize',
            'params' => ['protocolVersion' => '2025-06-18', 'capabilities' => [], 'clientInfo' => ['name' => 'codex', 'version' => '1']],
        ]);
        $response->assertOk();
        $this->assertSame('2025-06-18', $response->json('result.protocolVersion'));
        $this->assertSame('thedachnik', $response->json('result.serverInfo.name'));

        $unknown = $this->rpc(['jsonrpc' => '2.0', 'id' => 1, 'method' => 'initialize', 'params' => ['protocolVersion' => '1999-01-01']]);
        $this->assertSame('2025-06-18', $unknown->json('result.protocolVersion'));
    }

    public function test_tools_list_matches_contract(): void
    {
        $response = $this->rpc(['jsonrpc' => '2.0', 'id' => 1, 'method' => 'tools/list']);
        $response->assertOk();
        $tools = $response->json('result.tools');
        $this->assertCount(34, $tools);
        $names = array_column($tools, 'name');
        foreach (['task_create', 'task_merge', 'column_move_tasks', 'selection_add_task', 'task_aggregate', 'board_export'] as $expected) {
            $this->assertContains($expected, $names);
        }
        $byName = array_column($tools, null, 'name');
        $this->assertTrue($byName['task_list']['annotations']['readOnlyHint']);
        $this->assertFalse($byName['task_create']['annotations']['readOnlyHint']);
        $this->assertTrue($byName['board_delete']['annotations']['destructiveHint']);
    }

    public function test_unknown_method_and_tool_errors(): void
    {
        $method = $this->rpc(['jsonrpc' => '2.0', 'id' => 1, 'method' => 'nope']);
        $this->assertSame(-32601, $method->json('error.code'));

        $tool = $this->rpc(['jsonrpc' => '2.0', 'id' => 1, 'method' => 'tools/call', 'params' => ['name' => 'nope', 'arguments' => (object) []]]);
        $this->assertSame(-32602, $tool->json('error.code'));
    }

    public function test_domain_error_is_is_error_result(): void
    {
        $response = $this->rpc(['jsonrpc' => '2.0', 'id' => 1, 'method' => 'tools/call', 'params' => ['name' => 'board_summary', 'arguments' => ['board' => 'nope']]]);
        $response->assertOk();
        $this->assertTrue($response->json('result.isError'));
        $payload = json_decode((string) $response->json('result.content.0.text'), true);
        $this->assertSame('board_not_found', $payload['message']);
    }

    public function test_notifications_have_no_response(): void
    {
        $this->rpc(['jsonrpc' => '2.0', 'method' => 'notifications/initialized'])->assertNoContent(202);
    }

    public function test_read_only_token_cannot_write(): void
    {
        $readOnly = $this->postJson('/api/mcp-tokens', ['name' => 'RO', 'readOnly' => true])->json('secret');
        $response = $this->withHeaders(['Authorization' => "Bearer $readOnly"])
            ->postJson('/mcp', ['jsonrpc' => '2.0', 'id' => 1, 'method' => 'tools/call', 'params' => ['name' => 'task_create', 'arguments' => ['board' => 'x', 'title' => 'x']]]);
        $this->assertTrue($response->json('result.isError'));
        $payload = json_decode((string) $response->json('result.content.0.text'), true);
        $this->assertSame('read_only_token', $payload['message']);

        // Чтение этому же токену доступно.
        $read = $this->withHeaders(['Authorization' => "Bearer $readOnly"])
            ->postJson('/mcp', ['jsonrpc' => '2.0', 'id' => 1, 'method' => 'tools/call', 'params' => ['name' => 'board_list', 'arguments' => (object) []]]);
        $this->assertFalse($read->json('result.isError'));
    }

    public function test_get_and_delete_are_not_allowed(): void
    {
        $this->withHeaders(['Authorization' => "Bearer {$this->token}"])
            ->get('/mcp')->assertStatus(405);
        $this->withHeaders(['Authorization' => "Bearer {$this->token}"])
            ->delete('/mcp')->assertStatus(405);
    }

    public function test_stdio_command_requires_valid_token(): void
    {
        $this->artisan('mcp:serve', ['--transport' => 'stdio'])->assertExitCode(1);
    }
}
