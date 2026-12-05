<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Справочник исполнителей доски. id — идентичность (имена могут
// повторяться); портрет — data URL в longText.
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('assignees', function (Blueprint $table) {
            $table->foreignId('user_id');
            $table->string('board_id', 64);
            $table->string('id', 64);
            $table->string('name', 191);
            $table->string('color', 191)->nullable();
            $table->boolean('separator')->default(false);
            $table->longText('avatar')->nullable();
            $table->boolean('archived')->default(false);
            $table->unsignedInteger('position');
            $table->primary(['user_id', 'board_id', 'id']);
            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('assignees');
    }
};
