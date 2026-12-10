<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Журнал операций живой синхронизации: doc.patch применённые к документу
 * пользователя в порядке ревизий. Ревизия — монотонный счётчик пользователя
 * (колонка users.sync_revision): клиенты запрашивают дельты «с ревизии N»,
 * журнал короче сохранённой глубины схлопывается — клиент получает полный
 * документ. Строки заменяются каждым PUT снимка (replace-контракт).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('board_ops', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('revision');
            $table->json('operation');
            $table->timestamp('created_at')->useCurrent();
            $table->index(['user_id', 'revision']);
        });
        Schema::table('users', function (Blueprint $table) {
            $table->unsignedBigInteger('sync_revision')->default(0);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('board_ops');
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('sync_revision');
        });
    }
};
