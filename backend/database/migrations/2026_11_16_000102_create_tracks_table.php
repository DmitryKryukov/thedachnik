<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Колонки-треки доски в порядке ленты. board_id — строка клиента:
// партиал-валидацию ссылок выполняет сериализатор, а replace строк
// идёт в транзакции, поэтому FK на boards не ставим.
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tracks', function (Blueprint $table) {
            $table->foreignId('user_id');
            $table->string('board_id', 64);
            $table->string('id', 64);
            $table->string('name', 191);
            $table->string('color', 191)->nullable();
            $table->string('icon', 191)->nullable();
            $table->boolean('archived')->default(false);
            $table->boolean('separator')->default(false);
            $table->boolean('excluded_from_cuts')->default(false);
            $table->boolean('complete_on_move')->default(false);
            $table->unsignedInteger('position');
            $table->primary(['user_id', 'board_id', 'id']);
            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('tracks');
    }
};
