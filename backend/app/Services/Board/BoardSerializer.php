<?php

namespace App\Services\Board;

use App\Models\Assignee;
use App\Models\Tag;
use App\Models\Task;
use App\Models\Track;
use App\Models\Type;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

class BoardValidationException extends \RuntimeException {}

/**
 * Мост между v4-снимком доски (то, что хранит и шлёт фронтенд) и строками
 * БД. Валидация минимально-строгая: обязательные поля и типы проверяются,
 * значения enum сверяются, дубли id/имён отклоняются — мусор никогда не
 * попадает в БД. Replace всегда транзакционный: snapshot целиком заменяет
 * все строки пользователя.
 */
class BoardSerializer
{
    private const STATUSES = ['Open', 'Closed'];

    private const PRIORITIES = ['minor', 'normal', 'major'];

    /** @return array<string, mixed> */
    public function document(User $user): array
    {
        return [
            'version' => 4,
            'tracks' => Track::where('user_id', $user->id)->orderBy('position')->get()
                ->map(fn (Track $t) => $this->trackToDocument($t))->all(),
            'tasks' => Task::where('user_id', $user->id)->orderBy('position')->get()
                ->map(fn (Task $t) => $this->taskToDocument($t))->all(),
            'tags' => Tag::where('user_id', $user->id)->orderBy('position')->get()
                ->map(fn (Tag $t) => $this->tagOrTypeToDocument($t->name, $t->color, $t->icon, $t->client_id, $t->separator, $t->complete_on_add, $t->archived))->all(),
            'types' => Type::where('user_id', $user->id)->orderBy('position')->get()
                ->map(fn (Type $t) => $this->tagOrTypeToDocument($t->name, $t->color, $t->icon, $t->client_id, $t->separator, $t->complete_on_add, $t->archived))->all(),
            'assignees' => Assignee::where('user_id', $user->id)->orderBy('position')->get()
                ->map(fn (Assignee $a) => $this->assigneeToDocument($a))->all(),
        ];
    }

    /**
     * Полностью заменяет доску пользователя содержимым снимка.
     *
     * @param  array<string, mixed>  $document
     */
    public function replace(User $user, array $document): void
    {
        $parsed = $this->parse($document);
        DB::transaction(function () use ($user, $parsed) {
            Track::where('user_id', $user->id)->delete();
            Task::where('user_id', $user->id)->delete();
            Tag::where('user_id', $user->id)->delete();
            Type::where('user_id', $user->id)->delete();
            Assignee::where('user_id', $user->id)->delete();

            foreach ($parsed['tracks'] as $position => $row) {
                Track::create($row + ['user_id' => $user->id, 'position' => $position]);
            }
            foreach ($parsed['tasks'] as $position => $row) {
                Task::create($row + ['user_id' => $user->id, 'position' => $position]);
            }
            foreach ($parsed['tags'] as $position => $row) {
                Tag::create($row + ['user_id' => $user->id, 'position' => $position]);
            }
            foreach ($parsed['types'] as $position => $row) {
                Type::create($row + ['user_id' => $user->id, 'position' => $position]);
            }
            foreach ($parsed['assignees'] as $position => $row) {
                Assignee::create($row + ['user_id' => $user->id, 'position' => $position]);
            }
        });
    }

    /** @param  array<string, mixed>  $document */
    private function parse(array $document): array
    {
        if (($document['version'] ?? null) !== 4) {
            $this->fail('version must be 4');
        }

        $tracks = $this->parseTracks($this->list($document, 'tracks'));
        $tasks = $this->parseTasks($this->list($document, 'tasks'));
        $tags = $this->parseTagsOrTypes($this->list($document, 'tags'), 'tag');
        $types = $this->parseTagsOrTypes($this->list($document, 'types'), 'type');
        $assignees = $this->parseAssignees($this->list($document, 'assignees'));

        return [
            'tracks' => $tracks,
            'tasks' => $tasks,
            'tags' => $tags,
            'types' => $types,
            'assignees' => $assignees,
        ];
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
    private function parseTracks(array $items): array
    {
        $rows = [];
        $seenIds = [];
        foreach ($items as $index => $item) {
            $entity = $this->entity($item, "tracks[$index]");
            $id = $this->str($entity, 'id', "tracks[$index]");
            if (isset($seenIds[$id])) {
                $this->fail("duplicate track id $id");
            }
            $seenIds[$id] = true;
            $rows[] = [
                'id' => $id,
                'name' => $this->str($entity, 'name', "tracks[$index]"),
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
    private function parseTasks(array $items): array
    {
        $rows = [];
        $seenIds = [];
        foreach ($items as $index => $item) {
            $label = "tasks[$index]";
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
    private function parseTagsOrTypes(array $items, string $kind): array
    {
        $rows = [];
        $seenNames = [];
        foreach ($items as $index => $item) {
            $label = "{$kind}s[$index]";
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
    private function parseAssignees(array $items): array
    {
        $rows = [];
        $seenIds = [];
        foreach ($items as $index => $item) {
            $label = "assignees[$index]";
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
}
