<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Задачи пользователя. Многозначные поля (теги — имена, исполнители —
// id) — JSON-колонки; порядок задач внутри колонки — position.
// Ссылка на трек хранится строкой без FK-констрейнта: партиал-валидацию
// ссылок выполняет сериализатор, а replace строк идёт в транзакции.
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tasks', function (Blueprint $table) {
            $table->foreignId('user_id');
            $table->string('id', 64);
            $table->string('track_id', 64)->index();
            $table->text('title');
            $table->longText('description');
            $table->string('status', 16);
            $table->dateTime('created_at');
            $table->string('type', 191)->nullable();
            $table->string('priority', 16)->nullable();
            $table->json('tags');
            $table->json('assignees');
            $table->boolean('archived')->default(false);
            $table->unsignedInteger('position');
            $table->primary(['user_id', 'id']);
            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('tasks');
    }
};
