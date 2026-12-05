<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Выборки (спринты) доски: мета (имя/иконка/цвет) и упорядоченное
// членство задач (task_ids — JSON-массив id вручную заданном порядке).
// Членство живёт у выборки — задача о выборках не знает; replace-снимок
// канонизирует ссылки, поэтому FK на tasks не ставим.
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('selections', function (Blueprint $table) {
            $table->foreignId('user_id');
            $table->string('board_id', 64);
            $table->string('id', 64);
            $table->string('name', 191);
            $table->string('color', 191)->nullable();
            $table->string('icon', 191)->nullable();
            $table->json('task_ids');
            $table->unsignedInteger('position');
            $table->primary(['user_id', 'board_id', 'id']);
            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('selections');
    }
};
