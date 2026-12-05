<?php

namespace Tests\Feature;

// use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\ApiTestCase;

class ExampleTest extends ApiTestCase
{
    /**
     * Fallback отдаёт собранный SPA, когда сборка на месте; health — 200.
     */
    public function test_fallback_serves_index_when_built(): void
    {
        $response = $this->get('/');
        if (is_file(public_path('app/index.html'))) {
            $response->assertOk();
        } else {
            $response->assertStatus(404);
        }

        $this->get('/up')->assertStatus(200);
    }
}
