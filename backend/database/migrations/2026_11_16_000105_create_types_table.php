<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Справочник типов доски — та же модель, что у тегов: имя — идентичность,
// client_id только у сепараторов.
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('types', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id');
            $table->string('board_id', 64);
            $table->string('name', 191);
            $table->string('color', 191)->nullable();
            $table->string('icon', 191)->nullable();
            $table->string('client_id', 64)->nullable();
            $table->boolean('separator')->default(false);
            $table->boolean('complete_on_add')->default(false);
            $table->boolean('archived')->default(false);
            $table->unsignedInteger('position');
            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('types');
    }
};
