<?php

namespace App\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // Лимитер на вход/регистрацию; в тестовом окружении отключён —
        // браузерные сюиты логинятся десятки раз в минуту.
        RateLimiter::for('auth', function (Request $request) {
            return app()->runningUnitTests()
                ? [Limit::none()]
                : [Limit::perMinute(10)->by($request->ip())];
        });
    }
}
