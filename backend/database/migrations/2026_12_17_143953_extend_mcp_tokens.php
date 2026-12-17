<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('mcp_tokens', function (Blueprint $table): void {
            $table->json('board_ids')->nullable();
            $table->boolean('allow_destructive')->default(false);
            $table->timestamp('expires_at')->nullable();
        });
        Schema::create('mcp_receipts', function (Blueprint $table): void {
            $table->foreignId('token_id')->constrained('mcp_tokens')->cascadeOnDelete();
            $table->string('operation_id', 64);
            $table->char('fingerprint', 64);
            $table->longText('result');
            $table->timestamp('expires_at')->index();
            $table->primary(['token_id', 'operation_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('mcp_receipts');
        Schema::table('mcp_tokens', function (Blueprint $table): void {
            $table->dropColumn(['board_ids', 'allow_destructive', 'expires_at']);
        });
    }
};
