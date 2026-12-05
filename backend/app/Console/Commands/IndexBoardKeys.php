<?php

namespace App\Console\Commands;

use App\Models\User;
use App\Services\Board\BoardSerializer;
use Illuminate\Console\Command;

/**
 * Явный прогон индексации ключей deep links: доски получают code/number,
 * задачи — key. Штатно то же самое делает ленивый бэкфилл в GET /api/board;
 * команда нужна для проверки и прогонов перед миграциями данных.
 */
class IndexBoardKeys extends Command
{
    protected $signature = 'board:index {--user= : Проиндексировать только указанного пользователя}';

    protected $description = 'Проставить ключи deep links (code/number/key) всем доскам и задачам';

    public function handle(BoardSerializer $serializer): int
    {
        $query = User::query()->orderBy('id');
        if ($this->option('user')) {
            $query->where('name', $this->option('user'));
        }

        foreach ($query->get() as $user) {
            $serializer->ensureIndexed($user);
            $boards = $user->boards()->count();
            $tasks = $user->tasks()->count();
            $this->line("{$user->name}: досок {$boards}, задач {$tasks} — ключи проставлены");
        }

        return self::SUCCESS;
    }
}
