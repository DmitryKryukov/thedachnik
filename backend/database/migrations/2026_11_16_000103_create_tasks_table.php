<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Задачи доски. Многозначные поля (теги — имена, исполнители — id)
// — JSON-колонки; порядок задач внутри колонки — position. Ссылка на
// трек строкой без FK: партиал-валидацию ссылок выполняет сериализатор.
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tasks', function (Blueprint $table) {
            $table->foreignId('user_id');
            $table->string('board_id', 64);
            $table->string('id', 64);
            $table->string('track_id', 64);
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
            $table->primary(['user_id', 'board_id', 'id']);
            $table->index(['user_id', 'board_id', 'track_id']);
            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('tasks');
    }
};
