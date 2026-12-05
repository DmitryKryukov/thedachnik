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
        $built = is_file(public_path('index.html')) || is_file(public_path('app/index.html'));
        $response = $this->get('/');
        if ($built) {
            $response->assertOk();
        } else {
            $response->assertStatus(404);
        }

        $this->get('/up')->assertStatus(200);
    }

    /** /app — след прежней сборки; канонический адрес SPA — корень. */
    public function test_legacy_app_path_is_not_found(): void
    {
        $this->get('/app')->assertNotFound();
        $this->get('/app/')->assertNotFound();
        $this->get('/app/assets/index.js')->assertNotFound();
    }
}
