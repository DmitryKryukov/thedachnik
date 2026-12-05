<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Доски пользователя: мета (имя/иконка/цвет) и порядок в реестре.
// Содержимое доски (треки, задачи, справочники, выборки) живёт в
// собственных таблицах с ссылкой board_id; id доски — строка клиента.
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('boards', function (Blueprint $table) {
            $table->foreignId('user_id');
            $table->string('id', 64);
            $table->string('name', 191);
            $table->string('color', 191)->nullable();
            $table->string('icon', 191)->nullable();
            $table->unsignedInteger('position');
            $table->primary(['user_id', 'id']);
            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('boards');
    }
};
