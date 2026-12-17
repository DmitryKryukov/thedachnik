<?php

namespace App\Services\Board;

use App\Models\Assignee;
use App\Models\Board;
use App\Models\Selection;
use App\Models\Tag;
use App\Models\Task;
use App\Models\Track;
use App\Models\Type;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Мост между v5-снимком реестра досок (то, что хранит и шлёт фронтенд)
 * и строками БД. Валидация минимально-строгая: обязательные поля и типы
 * проверяются, значения enum сверяются, дубли id/имён отклоняются — мусор
 * никогда не попадает в БД. Replace всегда транзакционный: снимок целиком
 * заменяет все строки пользователя (все доски, содержимое и выборки).
 */
class BoardSerializer
{
    private const STATUSES = ['Open', 'Closed'];

    private const PRIORITIES = ['minor', 'normal', 'major'];

    private const VERSION = 5;

    /** @return array<string, mixed> */
    public function document(User $user, ?array $visibleIds = null, ?string $ref = null, bool $index = true): array
    {
        // Ленивый бэкфилл ключей deep links: на проиндексированном реестре
        // не пишет в БД ни строки — повторный GET ничего не меняет (AC-004).
        if ($index) {
            $this->ensureIndexed($user);
        }
        $boards = Board::where('user_id', $user->id)->orderBy('position')->get();
        if ($visibleIds !== null || $ref !== null) {
            $boards = $boards->filter(function (Board $board) use ($visibleIds, $ref): bool {
                if ($visibleIds !== null && ! in_array($board->id, $visibleIds, true)) {
                    return false;
                }

                return $ref === null || in_array(mb_strtolower(trim($ref)), array_map('mb_strtolower', [$board->id, (string) $board->code, $board->code.'-'.$board->number]), true);
            })->values();
        }
        // По одному запросу на коллекцию независимо от числа досок.
        $ids = $boards->pluck('id')->all();
        $children = [];
        if ($ids !== []) {
            foreach ([Track::class, Task::class, Tag::class, Type::class, Assignee::class, Selection::class] as $model) {
                $children[$model] = $model::where('user_id', $user->id)
                    ->when($visibleIds !== null || $ref !== null, fn ($query) => $query->whereIn('board_id', $ids))
                    ->orderBy('position')->get()->groupBy('board_id');
            }
        }
        $activeBoardId = in_array($user->active_board_id, $ids, true)
            ? $user->active_board_id
            : ($ids[0] ?? '');

        return [
            'version' => self::VERSION,
            'activeBoardId' => $activeBoardId,
            'boards' => $boards->map(fn (Board $board) => $this->boardToDocument($board, $children))->all(),
        ];
    }

    /**
     * Полностью заменяет реестр досок пользователя содержимым снимка.
     * Ключи deep links (code/number досок, key задач) принадлежат id и
     * переживают замену: строки пересоздаются, поэтому карты ключей
     * снимаются до удаления и восстанавливаются для тех же id. Новые строки
     * получают новые ключи, номера никогда не переиспользуются; присланные
     * клиентом ключи игнорируются (клиент присылает их только эхом).
     *
     * @param  array<string, mixed>  $document
     */
    public function replace(User $user, array $document, ?array $before = null): void
    {
        $parsed = $this->parse($document);
        $unchanged = [];
        $edits = [];
        foreach ($before['boards'] ?? [] as $position => $board) {
            $next = $document['boards'][$position] ?? null;
            if ($next === $board) {
                $unchanged[] = $board['id'];

                continue;
            }
            // При правке полей существующих задач сохраняем остальные строки,
            // ключи и позиции. Структурные изменения идут обычным путём.
            if ($next === null || array_diff_key($next, ['tasks' => true]) !== array_diff_key($board, ['tasks' => true])
                || array_column($next['tasks'], 'id') !== array_column($board['tasks'], 'id')) {
                continue;
            }
            $unchanged[] = $board['id'];
            foreach ($next['tasks'] as $index => $task) {
                if ($task !== $board['tasks'][$index]) {
                    $edits[] = [$board['id'], $parsed['boards'][$position]['tasks'][$index]];
                }
            }
        }
        DB::transaction(function () use ($user, $parsed, $unchanged, $edits): void {
            foreach ($edits as [$boardId,$row]) {
                Task::where('user_id', $user->id)->where('board_id', $boardId)->where('id', $row['id'])
                    ->update((new Task($row))->getAttributes());
            }
            if ($unchanged && count($unchanged) === count($parsed['boards']) && count($unchanged) === Board::where('user_id', $user->id)->count()) {
                $user->active_board_id = $parsed['activeBoardId'] !== '' ? $parsed['activeBoardId'] : null;
                $user->save();

                return;
            }
            $boardKeys = Board::where('user_id', $user->id)->get()
                ->mapWithKeys(fn (Board $board) => [$board->id => [
                    'code' => $board->code,
                    'number' => $board->number,
                    'next' => (int) $board->next_task_number,
                ]])->all();
            $taskKeys = Task::where('user_id', $user->id)->whereNotIn('board_id', $unchanged)->get(['id', 'board_id', 'key'])
                ->mapWithKeys(fn (Task $task) => [serialize([$task->board_id, $task->id]) => [
                    'key' => $task->key,
                    'board_id' => $task->board_id,
                ]])->all();

            foreach ([Track::class, Task::class, Tag::class, Type::class, Assignee::class, Selection::class] as $model) {
                $model::where('user_id', $user->id)->whereNotIn('board_id', $unchanged)->delete();
            }
            Board::where('user_id', $user->id)->whereNotIn('id', $unchanged)->delete();

            $boardNumber = (int) $user->next_board_number;
            $usedCodes = array_filter(array_column($boardKeys, 'code'));
            foreach ($parsed['boards'] as $position => $board) {
                if (in_array($board['id'], $unchanged, true)) {
                    continue;
                }
                $kept = $boardKeys[$board['id']] ?? null;
                if ($kept !== null && $kept['code'] !== null && $kept['number'] !== null) {
                    $code = $kept['code'];
                    $number = $kept['number'];
                } else {
                    $number = ++$boardNumber;
                    $code = BoardCode::unique($board['meta']['name'], $usedCodes);
                }
                $usedCodes[] = $code;

                // Номера задач: счётчик доски и выданные ключи только растут.
                $taskNumber = (int) ($kept['next'] ?? 0);
                foreach ($board['tasks'] as $row) {
                    $keptTask = $taskKeys[serialize([$board['id'], $row['id']])] ?? null;
                    if ($keptTask !== null && $keptTask['board_id'] === $board['id'] && $keptTask['key']) {
                        $taskNumber = max($taskNumber, self::keyNumber($keptTask['key']));
                    }
                }
                foreach ($board['tasks'] as $taskPosition => $row) {
                    $keptTask = $taskKeys[serialize([$board['id'], $row['id']])] ?? null;
                    $row['key'] = ($keptTask !== null && $keptTask['board_id'] === $board['id'] && $keptTask['key'])
                        ? $keptTask['key']
                        : BoardCode::taskKey($code, ++$taskNumber);
                    Task::create($row + ['user_id' => $user->id, 'board_id' => $board['id'], 'position' => $taskPosition]);
                }

                Board::create($board['meta'] + [
                    'user_id' => $user->id,
                    'position' => $position,
                    'code' => $code,
                    'number' => $number,
                    'next_task_number' => $taskNumber,
                ]);
                foreach ($board['tracks'] as $trackPosition => $row) {
                    Track::create($row + ['user_id' => $user->id, 'board_id' => $board['id'], 'position' => $trackPosition]);
                }
                foreach ($board['tags'] as $tagPosition => $row) {
                    Tag::create($row + ['user_id' => $user->id, 'board_id' => $board['id'], 'position' => $tagPosition]);
                }
                foreach ($board['types'] as $typePosition => $row) {
                    Type::create($row + ['user_id' => $user->id, 'board_id' => $board['id'], 'position' => $typePosition]);
                }
                foreach ($board['assignees'] as $assigneePosition => $row) {
                    Assignee::create($row + ['user_id' => $user->id, 'board_id' => $board['id'], 'position' => $assigneePosition]);
                }
                foreach ($board['selections'] as $selectionPosition => $row) {
                    Selection::create($row + ['user_id' => $user->id, 'board_id' => $board['id'], 'position' => $selectionPosition]);
                }
            }

            // Счётчик досок пользователя никогда не откатывается.
            $user->next_board_number = max((int) $user->next_board_number, $boardNumber);
            $user->active_board_id = $parsed['activeBoardId'] !== '' ? $parsed['activeBoardId'] : null;
            $user->save();
        });
    }

    /**
     * Ленивый бэкфилл ключей deep links: существующие доски получают
     * code/number, задачи — key. На полностью проиндексированном реестре
     * не выполняет ни одной записи.
     */
    public function ensureIndexed(User $user): void
    {
        $boards = Board::where('user_id', $user->id)->orderBy('position')->get();
        $missingBoards = $boards->filter(fn (Board $board) => $board->code === null || $board->number === null);
        $missingTasks = Task::where('user_id', $user->id)->whereNull('key')->exists();
        if ($missingBoards->isEmpty() && ! $missingTasks) {
            return;
        }

        DB::transaction(function () use ($user, $boards) {
            $usedCodes = $boards->pluck('code')->filter(fn ($code) => $code !== null)->values()->all();
            $number = (int) $user->next_board_number;
            foreach ($boards as $board) {
                if ($board->code === null || $board->number === null) {
                    $board->number = ++$number;
                    $board->code = BoardCode::unique($board->name, $usedCodes);
                    $usedCodes[] = $board->code;
                    Board::where('user_id', $board->user_id)->where('id', $board->id)
                        ->update(['code' => $board->code, 'number' => $board->number]);
                }
                $this->indexBoardTasks($board);
            }
            if ($number !== (int) $user->next_board_number) {
                $user->next_board_number = $number;
                $user->save();
            }
        });
    }

    /** Проставить ключи задач доски, не переиспользуя выданные номера. */
    private function indexBoardTasks(Board $board): void
    {
        $tasks = Task::where('user_id', $board->user_id)->where('board_id', $board->id)->orderBy('position')->get();
        $missing = $tasks->filter(fn (Task $task) => $task->key === null || $task->key === '');
        if ($missing->isEmpty()) {
            return;
        }

        $number = (int) $board->next_task_number;
        foreach ($tasks as $task) {
            $number = max($number, self::keyNumber($task->key));
        }
        foreach ($missing as $task) {
            $task->key = BoardCode::taskKey((string) $board->code, ++$number);
            Task::where('user_id', $board->user_id)->where('board_id', $board->id)
                ->where('id', $task->id)->update(['key' => $task->key]);
        }
        if ($number !== (int) $board->next_task_number) {
            $board->next_task_number = $number;
            Board::where('user_id', $board->user_id)->where('id', $board->id)
                ->update(['next_task_number' => $number]);
        }
    }

    /** Номер из ключа задачи (`DES-354` → 354); битый ключ даёт 0. */
    private static function keyNumber(?string $key): int
    {
        if ($key === null) {
            return 0;
        }
        $position = strrpos($key, '-');
        if ($position === false) {
            return 0;
        }

        return (int) substr($key, $position + 1);
    }

    /** @param  array<string, mixed>  $document */
    public function parse(array $document): array
    {
        if (($document['version'] ?? null) !== self::VERSION) {
            $this->fail('version must be '.self::VERSION);
        }

        $rawBoards = $this->documentList($document, 'boards');
        // Пустой список досок допустим: это «сервер без данных» — replace
        // в таком виде стирает реестр пользователя (сброс перед сидом).

        $boards = [];
        $seenIds = [];
        foreach ($rawBoards as $index => $item) {
            $label = "boards[$index]";
            $entity = $this->entity($item, $label);
            $id = $this->str($entity, 'id', $label);
            if (isset($seenIds[$id])) {
                $this->fail("duplicate board id $id");
            }
            $seenIds[$id] = true;

            $boards[] = [
                'id' => $id,
                'meta' => [
                    'id' => $id,
                    'name' => $this->str($entity, 'name', $label),
                    'color' => $this->optStr($entity, 'color'),
                    'icon' => $this->optStr($entity, 'icon'),
                ],
                'tracks' => $this->parseTracks($this->list($entity, 'tracks'), $label),
                'tasks' => $this->parseTasks($this->list($entity, 'tasks'), $label),
                'tags' => $this->parseTagsOrTypes($this->list($entity, 'tags'), 'tag', $label),
                'types' => $this->parseTagsOrTypes($this->list($entity, 'types'), 'type', $label),
                'assignees' => $this->parseAssignees($this->list($entity, 'assignees'), $label),
                'selections' => $this->parseSelections($this->list($entity, 'selections'), $label),
            ];
        }

        $activeBoardId = $this->optStr($document, 'activeBoardId');
        if ($activeBoardId === null || ! isset($seenIds[$activeBoardId])) {
            // Вид реестра сходится с фронтом: неизвестная активная доска
            // падает на первую в порядке реестра (пустой реестр — '').
            $activeBoardId = $boards[0]['id'] ?? '';
        }

        return [
            'boards' => $boards,
            'activeBoardId' => $activeBoardId,
        ];
    }

    /** @param  array<string, mixed>  $document */
    private function documentList(array $document, string $key): array
    {
        if (! array_key_exists($key, $document)) {
            $this->fail("$key must be an array");
        }

        return $this->list($document, $key);
    }

    /** @param  array<string, mixed>  $document */
    private function list(array $document, string $key): array
    {
        $value = $document[$key] ?? null;
        if ($value === null) {
            return [];
        }
        if (! is_array($value)) {
            $this->fail("$key must be an array");
        }

        return $value;
    }

    /** @param  array<mixed>  $items */
    private function parseTracks(array $items, string $boardLabel): array
    {
        $rows = [];
        $seenIds = [];
        foreach ($items as $index => $item) {
            $label = "$boardLabel.tracks[$index]";
            $entity = $this->entity($item, $label);
            $id = $this->str($entity, 'id', $label);
            if (isset($seenIds[$id])) {
                $this->fail("duplicate track id $id");
            }
            $seenIds[$id] = true;
            $rows[] = [
                'id' => $id,
                'name' => $this->str($entity, 'name', $label),
                'color' => $this->optStr($entity, 'color'),
                'icon' => $this->optStr($entity, 'icon'),
                'archived' => $this->bool($entity, 'archived'),
                'separator' => $this->bool($entity, 'separator'),
                'excluded_from_cuts' => $this->bool($entity, 'excludedFromCuts'),
                'complete_on_move' => $this->bool($entity, 'completeOnMove'),
            ];
        }

        return $rows;
    }

    /** @param  array<mixed>  $items */
    private function parseTasks(array $items, string $boardLabel): array
    {
        $rows = [];
        $seenIds = [];
        foreach ($items as $index => $item) {
            $label = "$boardLabel.tasks[$index]";
            $entity = $this->entity($item, $label);
            $id = $this->str($entity, 'id', $label);
            if (isset($seenIds[$id])) {
                $this->fail("duplicate task id $id");
            }
            $seenIds[$id] = true;

            $status = $this->str($entity, 'status', $label);
            if (! in_array($status, self::STATUSES, true)) {
                $this->fail("$label.status must be one of: ".implode(', ', self::STATUSES));
            }
            $priority = $this->optStr($entity, 'priority');
            if ($priority !== null && ! in_array($priority, self::PRIORITIES, true)) {
                $this->fail("$label.priority must be one of: ".implode(', ', self::PRIORITIES));
            }
            $createdAt = $this->str($entity, 'createdAt', $label);
            if (strtotime($createdAt) === false) {
                $this->fail("$label.createdAt must be an ISO date string");
            }

            $rows[] = [
                'id' => $id,
                // Пустой trackId/описание фронт-кодек восстанавливает
                // дефолтами ('default'/''), повторяем его поведение.
                'track_id' => $this->optStr($entity, 'trackId') ?? 'default',
                'title' => $this->str($entity, 'title', $label),
                'description' => $this->optStr($entity, 'description') ?? '',
                'status' => $status,
                'created_at' => Carbon::parse($createdAt)->toDateTimeString(),
                'type' => $this->optStr($entity, 'type'),
                'priority' => $priority,
                'tags' => $this->strList($entity, 'tags', $label),
                'assignees' => $this->strList($entity, 'assignees', $label),
                'archived' => $this->bool($entity, 'archived'),
            ];
        }

        return $rows;
    }

    /** @param  array<mixed>  $items */
    private function parseTagsOrTypes(array $items, string $kind, string $boardLabel): array
    {
        $rows = [];
        $seenNames = [];
        foreach ($items as $index => $item) {
            $label = "$boardLabel.{$kind}s[$index]";
            $entity = $this->entity($item, $label);
            $name = $this->str($entity, 'name', $label);
            $separator = $this->bool($entity, 'separator');
            // Не-сепараторы уникальны по имени без учёта регистра
            // (как на фронте); линии-сепараторы могут совпадать именами.
            if (! $separator) {
                $key = mb_strtolower($name);
                if (isset($seenNames[$key])) {
                    $this->fail("duplicate $kind name $name");
                }
                $seenNames[$key] = true;
            }

            $rows[] = [
                'name' => $name,
                'color' => $this->optStr($entity, 'color'),
                'icon' => $this->optStr($entity, 'icon'),
                'client_id' => $this->optStr($entity, 'id'),
                'separator' => $separator,
                'complete_on_add' => $this->bool($entity, 'completeOnAdd'),
                'archived' => $this->bool($entity, 'archived'),
            ];
        }

        return $rows;
    }

    /** @param  array<mixed>  $items */
    private function parseAssignees(array $items, string $boardLabel): array
    {
        $rows = [];
        $seenIds = [];
        foreach ($items as $index => $item) {
            $label = "$boardLabel.assignees[$index]";
            $entity = $this->entity($item, $label);
            $id = $this->str($entity, 'id', $label);
            if (isset($seenIds[$id])) {
                $this->fail("duplicate assignee id $id");
            }
            $seenIds[$id] = true;

            $rows[] = [
                'id' => $id,
                'name' => $this->str($entity, 'name', $label),
                'color' => $this->optStr($entity, 'color'),
                'separator' => $this->bool($entity, 'separator'),
                'avatar' => $this->optStr($entity, 'avatar'),
                'archived' => $this->bool($entity, 'archived'),
            ];
        }

        return $rows;
    }

    /** @param  array<mixed>  $items */
    private function parseSelections(array $items, string $boardLabel): array
    {
        $rows = [];
        $seenIds = [];
        foreach ($items as $index => $item) {
            $label = "$boardLabel.selections[$index]";
            $entity = $this->entity($item, $label);
            $id = $this->str($entity, 'id', $label);
            if (isset($seenIds[$id])) {
                $this->fail("duplicate selection id $id");
            }
            $seenIds[$id] = true;

            $rows[] = [
                'id' => $id,
                'name' => $this->str($entity, 'name', $label),
                'color' => $this->optStr($entity, 'color'),
                'icon' => $this->optStr($entity, 'icon'),
                'task_ids' => $this->strList($entity, 'taskIds', $label),
            ];
        }

        return $rows;
    }

    /** @param  mixed  $item */
    private function entity($item, string $label): array
    {
        if (! is_array($item) || array_is_list($item)) {
            $this->fail("$label must be an object");
        }

        return $item;
    }

    /** @param  array<string, mixed>  $entity */
    private function str(array $entity, string $key, string $label): string
    {
        $value = $entity[$key] ?? null;
        if (! is_string($value)) {
            $this->fail("$label.$key must be a string");
        }

        return $value;
    }

    /** @param  array<string, mixed>  $entity */
    private function optStr(array $entity, string $key): ?string
    {
        $value = $entity[$key] ?? null;
        if ($value === null) {
            return null;
        }
        if (! is_string($value)) {
            $this->fail("$key must be a string or null");
        }

        return $value;
    }

    /** @param  array<string, mixed>  $entity */
    private function bool(array $entity, string $key): bool
    {
        $value = $entity[$key] ?? false;
        if (! is_bool($value)) {
            $this->fail("$key must be a boolean");
        }

        return $value;
    }

    /** @param  array<string, mixed>  $entity */
    private function strList(array $entity, string $key, string $label): array
    {
        $value = $entity[$key] ?? null;
        if ($value === null) {
            return [];
        }
        if (! is_array($value)) {
            $this->fail("$label.$key must be an array of strings");
        }
        foreach ($value as $entry) {
            if (! is_string($entry)) {
                $this->fail("$label.$key must be an array of strings");
            }
        }

        return $value;
    }

    private function fail(string $message): never
    {
        throw new BoardValidationException($message);
    }

    /** @return array<string, mixed> */
    private function boardToDocument(Board $board, array $children): array
    {
        $items = fn (string $model): Collection => $children[$model]->get($board->id, collect());

        // Содержимое доски всегда присутствует ключами — даже пустое:
        // фронт-кодек ждёт массивы tracks/tasks/… на месте.
        return array_filter([
            'id' => $board->id,
            'name' => $board->name,
            'color' => $board->color,
            'icon' => $board->icon,
            'code' => $board->code,
            'number' => $board->number,
            'key' => $board->code !== null && $board->number !== null
                ? BoardCode::taskKey($board->code, (int) $board->number)
                : null,
        ], fn ($value) => $value !== null) + [
            'tracks' => $items(Track::class)
                ->map(fn (Track $t) => $this->trackToDocument($t))->all(),
            'tasks' => $items(Task::class)
                ->map(fn (Task $t) => $this->taskToDocument($t))->all(),
            'tags' => $items(Tag::class)
                ->map(fn (Tag $t) => $this->tagOrTypeToDocument($t->name, $t->color, $t->icon, $t->client_id, $t->separator, $t->complete_on_add, $t->archived))->all(),
            'types' => $items(Type::class)
                ->map(fn (Type $t) => $this->tagOrTypeToDocument($t->name, $t->color, $t->icon, $t->client_id, $t->separator, $t->complete_on_add, $t->archived))->all(),
            'assignees' => $items(Assignee::class)
                ->map(fn (Assignee $a) => $this->assigneeToDocument($a))->all(),
            'selections' => $items(Selection::class)
                ->map(fn (Selection $s) => $this->selectionToDocument($s))->all(),
        ];
    }

    /** @return array<string, mixed> */
    private function trackToDocument(Track $track): array
    {
        return array_filter([
            'id' => $track->id,
            'name' => $track->name,
            'color' => $track->color,
            'icon' => $track->icon,
            'archived' => $track->archived ?: null,
            'separator' => $track->separator ?: null,
            'excludedFromCuts' => $track->excluded_from_cuts ?: null,
            'completeOnMove' => $track->complete_on_move ?: null,
        ], fn ($value) => $value !== null);
    }

    /** @return array<string, mixed> */
    private function taskToDocument(Task $task): array
    {
        return array_filter([
            'id' => $task->id,
            'key' => $task->key,
            'title' => $task->title,
            'description' => $task->description,
            'status' => $task->status,
            'createdAt' => $task->created_at?->toISOString(),
            'trackId' => $task->track_id,
            'type' => $task->type,
            'priority' => $task->priority,
            'assignees' => $task->assignees,
            'tags' => $task->tags,
            'archived' => $task->archived ?: null,
        ], fn ($value) => $value !== null);
    }

    /** @return array<string, mixed> */
    private function tagOrTypeToDocument(?string $name, ?string $color, ?string $icon, ?string $clientId, bool $separator, bool $completeOnAdd, bool $archived): array
    {
        return array_filter([
            'name' => $name,
            'color' => $color,
            'icon' => $icon,
            'id' => $clientId,
            'separator' => $separator ?: null,
            'completeOnAdd' => $completeOnAdd ?: null,
            'archived' => $archived ?: null,
        ], fn ($value) => $value !== null);
    }

    /** @return array<string, mixed> */
    private function assigneeToDocument(Assignee $assignee): array
    {
        return array_filter([
            'id' => $assignee->id,
            'name' => $assignee->name,
            'color' => $assignee->color,
            'separator' => $assignee->separator ?: null,
            'avatar' => $assignee->avatar,
            'archived' => $assignee->archived ?: null,
        ], fn ($value) => $value !== null);
    }

    /** @return array<string, mixed> */
    private function selectionToDocument(Selection $selection): array
    {
        return array_filter([
            'id' => $selection->id,
            'name' => $selection->name,
            'color' => $selection->color,
            'icon' => $selection->icon,
            'taskIds' => $selection->task_ids ?? [],
        ], fn ($value) => $value !== null);
    }
}
