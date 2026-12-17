<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Старые журналы с неоднозначными ревизиями нельзя проигрывать.
        // Доски остаются источником истины, клиент получит полный снимок.
        $conflicts = DB::table('board_ops')->select('user_id')->groupBy('user_id', 'revision')
            ->havingRaw('count(*) > 1')->pluck('user_id');
        $broken = DB::table('board_ops')->join('users', 'users.id', '=', 'board_ops.user_id')
            ->whereColumn('board_ops.revision', '>', 'users.sync_revision')->distinct()->pluck('user_id');
        $missing = DB::table('tasks as t')->leftJoin('tracks as tr', function ($join): void {
            $join->on('tr.user_id', '=', 't.user_id')->on('tr.board_id', '=', 't.board_id')->on('tr.id', '=', 't.track_id');
        })->whereNull('tr.id')->where('t.track_id', 'default')->distinct()->get(['t.user_id', 't.board_id']);
        DB::transaction(function () use ($conflicts, $broken, $missing): void {
            foreach ($missing as $row) {
                $scope = ['user_id' => $row->user_id, 'board_id' => $row->board_id];
                DB::table('tracks')->insert($scope + ['id' => 'default', 'name' => 'Задачи', 'position' => 1 + (int) DB::table('tracks')->where($scope)->max('position')]);
            }
            foreach ($conflicts->concat($broken)->concat($missing->pluck('user_id'))->unique() as $owner) {
                $journal = DB::table('board_ops')->where('user_id', $owner);
                $user = DB::table('users')->where('id', $owner);
                $user->update(['sync_revision' => 1 + max((int) $user->value('sync_revision'), (int) $journal->max('revision'))]);
                $journal->delete();
            }
        });
        Schema::table('board_ops', function (Blueprint $table): void {
            $table->unique(['user_id', 'revision']);
            $table->string('operation_id', 64)->nullable();
            $table->unique(['user_id', 'operation_id']);
        });
    }

    public function down(): void
    {
        Schema::table('board_ops', function (Blueprint $table): void {
            $table->dropUnique(['user_id', 'revision']);
            $table->dropUnique(['user_id', 'operation_id']);
            $table->dropColumn('operation_id');
        });
    }
};
