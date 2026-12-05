<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Справочник тегов доски. Идентичность тега — имя (уникально в рамках
// доски без учёта регистра — проверяет сериализатор: у сепараторов-линий
// имена могут совпадать, поэтому уникального индекса в БД нет); client_id
// держит строковый id, который фронт выдаёт только сепараторам.
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tags', function (Blueprint $table) {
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
        Schema::dropIfExists('tags');
    }
};
