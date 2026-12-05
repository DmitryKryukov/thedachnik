<?php

namespace Tests\Feature;

use Tests\ApiTestCase;

class AuthTest extends ApiTestCase
{
    public function test_register_creates_user_and_logs_in(): void
    {
        $response = $this->postJson('/api/register', ['name' => 'Ася', 'code' => '123456']);
        $response->assertStatus(201)->assertJson(['user' => ['name' => 'Ася']]);

        $this->getJson('/api/user')->assertOk()->assertJson(['user' => ['name' => 'Ася']]);
        $this->getJson('/api/board')->assertOk();
    }

    public function test_login_works_case_insensitively(): void
    {
        $this->postJson('/api/register', ['name' => 'Влад', 'code' => '654321']);
        $this->postJson('/api/logout')->assertStatus(204);

        $this->postJson('/api/login', ['name' => 'влад', 'code' => '654321'])
            ->assertOk()
            ->assertJson(['user' => ['name' => 'Влад']]);
        $this->getJson('/api/board')->assertOk();
    }

    public function test_register_rejects_taken_name_in_any_case(): void
    {
        $this->postJson('/api/register', ['name' => 'Оля', 'code' => '111222']);

        $this->postJson('/api/register', ['name' => 'Оля', 'code' => '333444'])
            ->assertStatus(422)
            ->assertJson(['errors' => ['name' => ['name_taken']]]);
        $this->postJson('/api/register', ['name' => 'оля', 'code' => '333444'])
            ->assertStatus(422)
            ->assertJson(['errors' => ['name' => ['name_taken']]]);
    }

    public function test_register_validates_code_and_name(): void
    {
        $this->postJson('/api/register', ['name' => 'Дима'])
            ->assertStatus(422)
            ->assertJson(['errors' => ['code' => ['code_required']]]);
        $this->postJson('/api/register', ['name' => 'Дима', 'code' => str_repeat('ж', 192)])
            ->assertStatus(422)
            ->assertJson(['errors' => ['code' => ['code_too_long']]]);
        $this->postJson('/api/register', ['code' => 'секрет'])
            ->assertStatus(422)
            ->assertJson(['errors' => ['name' => ['name_required']]]);
    }

    public function test_password_is_free_text_and_legacy_codes_still_work(): void
    {
        // Новый код-пароль — произвольный текст.
        $this->postJson('/api/register', ['name' => 'Ася', 'code' => 'мой новый пароль'])
            ->assertStatus(201);
        $this->postJson('/api/logout')->assertStatus(204);
        $this->postJson('/api/login', ['name' => 'Ася', 'code' => 'мой новый пароль'])
            ->assertOk()
            ->assertJson(['user' => ['name' => 'Ася']]);

        // Старые 6-значные коды остаются валидными.
        $this->postJson('/api/logout')->assertStatus(204);
        $this->postJson('/api/register', ['name' => 'Влад', 'code' => '123456'])
            ->assertStatus(201);
        $this->postJson('/api/logout')->assertStatus(204);
        $this->postJson('/api/login', ['name' => 'Влад', 'code' => '123456'])
            ->assertOk()
            ->assertJson(['user' => ['name' => 'Влад']]);
    }

    public function test_login_wrong_code_and_unknown_user_share_one_error(): void
    {
        $this->postJson('/api/register', ['name' => 'Ася', 'code' => '123456']);

        $this->postJson('/api/login', ['name' => 'Ася', 'code' => '999999'])
            ->assertStatus(422)
            ->assertJson(['errors' => ['code' => ['invalid_credentials']]]);
        $this->postJson('/api/login', ['name' => 'Незнакомец', 'code' => '123456'])
            ->assertStatus(422)
            ->assertJson(['errors' => ['code' => ['invalid_credentials']]]);
    }

    public function test_logout_kills_session(): void
    {
        $this->postJson('/api/register', ['name' => 'Оля', 'code' => '111222']);
        $this->postJson('/api/logout')->assertStatus(204);
        $this->getJson('/api/board')->assertUnauthorized();
        $this->getJson('/api/user')->assertUnauthorized();
    }

    public function test_me_requires_auth(): void
    {
        $this->getJson('/api/user')->assertUnauthorized();
    }
}
