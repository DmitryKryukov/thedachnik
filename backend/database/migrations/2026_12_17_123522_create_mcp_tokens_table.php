<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Персональные токены MCP: один токен — один владелец-пользователь и его же
 * права (user_id-скоупинг досок не меняется). Секрет хранится хешем: токен
 * показывается владельцу один раз при создании.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('mcp_tokens', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('name', 64);
            $table->string('token_hash', 64)->unique();
            // «Только чтение»: пишущие инструменты токену недоступны.
            $table->boolean('read_only')->default(false);
            $table->timestamp('last_used_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('mcp_tokens');
    }
};
