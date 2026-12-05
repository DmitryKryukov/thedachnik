<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Ключи deep links для досок и задач: код доски (транслит имени, уникален в
// рамках пользователя), сквозной номер доски и сквозной номер задачи внутри
// доски (boards.next_task_number — только счётчик, ключ задачи хранится в
// tasks.key как CODE-N). Сервер — единственный владелец этих полей: клиент
// присылает их эхом, и на веру они не принимаются (BoardSerializer).
// Поля nullable: существующие строки добирает ленивый бэкфилл (GET /api/board
// и artisan board:index), а NULL в уникальных индексах не мешает миграции.
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('boards', function (Blueprint $table) {
            $table->string('code', 8)->nullable();
            $table->unsignedInteger('number')->nullable();
            $table->unsignedInteger('next_task_number')->default(0);
            $table->unique(['user_id', 'code']);
        });

        Schema::table('tasks', function (Blueprint $table) {
            $table->string('key', 32)->nullable();
            $table->unique(['user_id', 'key']);
        });

        Schema::table('users', function (Blueprint $table) {
            $table->unsignedInteger('next_board_number')->default(0);
        });
    }

    public function down(): void
    {
        Schema::table('boards', function (Blueprint $table) {
            $table->dropUnique(['user_id', 'code']);
            $table->dropColumn(['code', 'number', 'next_task_number']);
        });

        Schema::table('tasks', function (Blueprint $table) {
            $table->dropUnique(['user_id', 'key']);
            $table->dropColumn('key');
        });

        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('next_board_number');
        });
    }
};
