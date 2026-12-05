<?php

namespace Tests\Feature;

use App\Models\Board;
use App\Models\Task;
use App\Models\User;
use Tests\ApiTestCase;

class ProfileTest extends ApiTestCase
{
    public function test_update_name_rejects_collision(): void
    {
        $this->postJson('/api/register', ['name' => 'Ася', 'code' => '123456']);
        $this->postJson('/api/logout');
        $this->postJson('/api/register', ['name' => 'Влад', 'code' => '654321']);

        $this->patchJson('/api/profile', ['name' => 'Ася'])
            ->assertStatus(422)
            ->assertJson(['errors' => ['name' => ['name_taken']]]);
        $this->patchJson('/api/profile', ['name' => 'ася'])
            ->assertStatus(422)
            ->assertJson(['errors' => ['name' => ['name_taken']]]);
        // Смена на собственное имя в другом регистре — коллизии нет.
        $this->patchJson('/api/profile', ['name' => 'влад'])
            ->assertOk()
            ->assertJson(['user' => ['name' => 'влад']]);
    }

    public function test_update_code_replaces_password(): void
    {
        $this->postJson('/api/register', ['name' => 'Оля', 'code' => '111222']);
        $this->patchJson('/api/profile', ['code' => '333444'])->assertOk();
        $this->postJson('/api/logout');

        $this->postJson('/api/login', ['name' => 'Оля', 'code' => '111222'])
            ->assertStatus(422);
        $this->postJson('/api/login', ['name' => 'Оля', 'code' => '333444'])
            ->assertOk();
    }

    public function test_update_requires_at_least_one_field(): void
    {
        $this->postJson('/api/register', ['name' => 'Дима', 'code' => '123456']);
        $this->patchJson('/api/profile', [])
            ->assertStatus(422)
            ->assertJson(['errors' => ['name' => ['nothing_to_update']]]);
    }

    public function test_destroy_deletes_account_with_board(): void
    {
        $this->postJson('/api/register', ['name' => 'Ася', 'code' => '123456']);
        $user = User::where('name', 'Ася')->firstOrFail();
        Board::create(['user_id' => $user->id, 'id' => 'board-1', 'name' => 'Задачи', 'position' => 0]);
        Task::create([
            'user_id' => $user->id,
            'board_id' => 'board-1',
            'id' => 't1',
            'track_id' => 'default',
            'title' => 'Полить',
            'description' => '',
            'status' => 'Open',
            'created_at' => '2026-11-03 10:00:00',
            'tags' => [],
            'assignees' => [],
            'position' => 0,
        ]);

        $this->deleteJson('/api/account')->assertStatus(204);
        $this->assertDatabaseMissing('users', ['name' => 'Ася']);
        $this->assertDatabaseMissing('boards', ['id' => 'board-1']);
        $this->assertDatabaseCount('tasks', 0);
        $this->getJson('/api/board')->assertUnauthorized();

        $this->postJson('/api/login', ['name' => 'Ася', 'code' => '123456'])
            ->assertStatus(422)
            ->assertJson(['errors' => ['code' => ['invalid_credentials']]]);
    }
}
