<?php

namespace App\Providers;

use App\Services\Mcp\McpContext;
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
        // Идентичность вызывающего MCP (пользователь + флаг «только чтение»)
        // живёт на запрос: HTTP-мидлвара или stdio-команда заполняют её до
        // вызова инструментов.
        $this->app->scoped(McpContext::class);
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

        // MCP-транспорт: агенту доступны частые чтения и серии вызовов —
        // лимит мягкий, по IP.
        RateLimiter::for('mcp', function (Request $request) {
            return [Limit::perMinute(120)->by('mcp:'.$request->ip())];
        });
    }
}
