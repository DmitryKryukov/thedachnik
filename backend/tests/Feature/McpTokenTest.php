<?php

namespace Tests\Feature;

use App\Models\McpToken;
use Tests\ApiTestCase;

/**
 * Персональные токены MCP: выдача (секрет один раз), список, отзыв и
 * ошибки валидации.
 */
class McpTokenTest extends ApiTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->postJson('/api/register', ['name' => 'Ася', 'code' => '123456']);
    }

    public function test_secret_is_returned_once_and_list_hides_it(): void
    {
        $created = $this->postJson('/api/mcp-tokens', ['name' => 'Codex', 'readOnly' => true]);
        $created->assertStatus(201);
        $secret = $created->json('secret');
        $this->assertStringStartsWith('mcp_', $secret);
        $this->assertSame('Codex', $created->json('token.name'));
        $this->assertTrue($created->json('token.readOnly'));
        $this->assertNull($created->json('token.lastUsedAt'));

        $list = $this->getJson('/api/mcp-tokens');
        $list->assertOk();
        $tokens = $list->json('tokens');
        $this->assertCount(1, $tokens);
        $this->assertArrayNotHasKey('secret', $tokens[0]);
        $this->assertStringNotContainsString($secret, (string) json_encode($tokens));
    }

    public function test_revoke_invalidates_token(): void
    {
        $secret = $this->postJson('/api/mcp-tokens', ['name' => 'Local'])->json('secret');
        $id = $this->getJson('/api/mcp-tokens')->json('tokens.0.id');

        $this->withHeaders(['Authorization' => "Bearer $secret"])
            ->postJson('/mcp', ['jsonrpc' => '2.0', 'id' => 1, 'method' => 'ping'])
            ->assertOk();

        $this->deleteJson("/api/mcp-tokens/$id")->assertNoContent();
        $this->deleteJson("/api/mcp-tokens/$id")->assertStatus(404);

        $this->withHeaders(['Authorization' => "Bearer $secret"])
            ->postJson('/mcp', ['jsonrpc' => '2.0', 'id' => 1, 'method' => 'ping'])
            ->assertStatus(401);
    }

    public function test_optional_name_and_expiry_presets(): void
    {
        $this->freezeSecond();
        foreach ([1 => [], 30 => ['name' => ''], 90 => ['name' => '   '], 365 => ['name' => null]] as $days => $payload) {
            $response = $this->postJson('/api/mcp-tokens', $payload + ['expiresInDays' => $days])
                ->assertCreated()
                ->assertJsonPath('token.name', 'Новый токен')
                ->assertJsonPath('token.readOnly', true)
                ->assertJsonPath('token.expiresAt', now()->addDays($days)->toISOString());
            $this->assertDatabaseHas('mcp_tokens', [
                'id' => $response->json('token.id'),
                'name' => 'Новый токен',
                'expires_at' => now()->addDays($days)->toDateTimeString(),
            ]);
        }
        $this->postJson('/api/mcp-tokens', ['name' => '  Помощник  '])
            ->assertCreated()->assertJsonPath('token.name', 'Помощник')
            ->assertJsonPath('token.expiresAt', now()->addDays(30)->toISOString());
    }

    public function test_validation_codes(): void
    {
        $this->postJson('/api/mcp-tokens', ['name' => ['invalid']])
            ->assertUnprocessable()->assertJsonValidationErrors('name');
        $this->postJson('/api/mcp-tokens', ['name' => str_repeat('д', 65)])
            ->assertStatus(422)
            ->assertJson(['message' => 'name_too_long']);
    }

    public function test_tokens_are_scoped_per_user(): void
    {
        $this->postJson('/api/mcp-tokens', ['name' => 'Мой']);
        $this->postJson('/api/logout')->assertNoContent();
        $this->postJson('/api/register', ['name' => 'Влад', 'code' => '123456']);
        $this->getJson('/api/mcp-tokens')->assertOk()->assertJson(['tokens' => []]);
    }

    public function test_cli_can_issue_and_revoke(): void
    {
        $this->artisan('mcp:token', ['user' => 'Ася', '--read-only' => true])->assertExitCode(0);
        $token = McpToken::first();
        $this->assertTrue($token->read_only);
        $this->assertSame('cli', $token->name, 'без --name токен называется cli');

        $this->artisan('mcp:token', ['user' => 'Ася', '--name' => 'Codex CLI'])->assertExitCode(0);
        $this->assertSame('Codex CLI', McpToken::orderByDesc('id')->first()->name, '--name задаёт имя токена');

        $this->artisan('mcp:token', ['user' => 'Ася', '--revoke' => (string) $token->id])->assertExitCode(0);
        $this->assertNull(McpToken::find($token->id));
        $this->artisan('mcp:token', ['user' => 'Нет такой'])->assertExitCode(1);
    }
}
