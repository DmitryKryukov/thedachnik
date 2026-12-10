<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Services\Board\BoardSerializer;
use App\Services\Board\BoardValidationException;
use App\Services\Board\SyncOps;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

class BoardController extends Controller
{
    /** Глубина журнала операций (слишком старое — клиенту полный документ). */
    private const SYNC_RETENTION_ROWS = 500;

    public function show(Request $request, BoardSerializer $serializer): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        return response()->json($this->withRevision($serializer->document($user), $user));
    }

    public function update(Request $request, BoardSerializer $serializer): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        try {
            $serializer->replace($user, (array) $request->json()->all());
        } catch (BoardValidationException $exception) {
            return response()->json([
                'message' => 'board_invalid',
                'errors' => ['board' => [$exception->getMessage()]],
            ], 422);
        }

        // Replace-контракт (импорт/восстановление/старые вкладки) схлопывает
        // журнал операций: следующий поллер получает полный документ.
        DB::table('board_ops')->where('user_id', $user->id)->delete();
        $user->sync_revision = (int) $user->sync_revision + 1;
        $user->save();

        // PUT отвечает 200 с актуальным документом: клиент обязан принять
        // из него ключи deep links, назначенные только что созданным строкам
        // (новые задачи получают URL сразу после первого сохранения).
        return response()->json($this->withRevision($serializer->document($user), $user));
    }

    /**
     * Дельты живой синхронизации: операции после ревизии `since`. Журнал
     * короче сохранённой глубины может не покрывать запрос — тогда клиент
     * получает полный документ (full) и перечитывает его целиком.
     */
    public function opsIndex(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $since = max(0, (int) $request->query('since', 0));
        $rows = DB::table('board_ops')
            ->where('user_id', $user->id)
            ->where('revision', '>', $since)
            ->orderBy('revision')
            ->get(['revision', 'operation']);
        $covered = $rows->isNotEmpty() && (int) $rows->first()->revision <= $since + 1;
        $stale = $since > 0 && ! $covered && (int) $user->sync_revision > $since;

        if ($stale) {
            return response()->json([
                'full' => true,
                'revision' => (int) $user->sync_revision,
                'document' => (new BoardSerializer())->document($user),
            ]);
        }

        return response()->json([
            'revision' => (int) $user->sync_revision,
            'ops' => $rows->map(fn ($row) => json_decode((string) $row->operation, true))->values()->all(),
        ]);
    }

    /**
     * Пакет операций живой синхронизации: применяется по одному к текущему
     * документу (порядок — порядок ревизий), затем сохраняется существующим
     * replace-контрактом (он же назначает ключи deep links новым строкам).
     * В ответе — операции, обогащённые ключами: создатель и слушатели
     * получают адреса созданных сущностей одной порцией.
     */
    public function opsStore(Request $request, BoardSerializer $serializer): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        // Тело читается сырым: глобальный ConvertEmptyStringsToNull превращает
        // пустую строку поля в null, а контракт doc.patch различает их
        // (null — «поле убрано», '' — легальное значение). Через input-bag
        // пустые описания задач стирались бы применением операции.
        $payload = json_decode($request->getContent(), true);
        if (! is_array($payload)) {
            return response()->json(['message' => 'board_invalid'], 422);
        }

        try {
            $validated = Validator::make($payload, [
                'ops' => ['required', 'array', 'max:500'],
                'ops.*.id' => ['required', 'string', 'max:64'],
                'ops.*.patch' => ['required', 'array'],
            ])->validate();
        } catch (ValidationException $exception) {
            return response()->json([
                'message' => $exception->getMessage(),
                'errors' => $exception->errors(),
            ], 422);
        }

        try {
            $document = $serializer->document($user);
            foreach ($validated['ops'] as $op) {
                $document = SyncOps::apply($document, (array) $op['patch']);
            }
            $serializer->replace($user, $document);
        } catch (BoardValidationException $exception) {
            return response()->json([
                'message' => 'board_invalid',
                'errors' => ['board' => [$exception->getMessage()]],
            ], 422);
        }

        // Ключи deep links назначены replace'ом: журнал получает операции,
        // обогащённые ключами, — клиенты-приёмники строят адреса без ожидания.
        $fresh = $serializer->document($user);
        $revision = (int) $user->sync_revision;
        $rows = [];
        $echoed = [];
        foreach ($validated['ops'] as $op) {
            $revision += 1;
            $operation = [
                'v' => 1,
                'type' => 'doc.patch',
                'id' => (string) $op['id'],
                'patch' => SyncOps::enrich((array) $op['patch'], $fresh),
            ];
            $rows[] = [
                'user_id' => $user->id,
                'revision' => $revision,
                'operation' => json_encode($operation, JSON_UNESCAPED_UNICODE),
                'created_at' => now(),
            ];
            $echoed[] = $operation;
        }
        DB::transaction(function () use ($rows, $revision, $user) {
            DB::table('board_ops')->insert($rows);
            $user->sync_revision = $revision;
            $user->save();
            // Слишком старые записи схлопываются: клиент без покрытия получает
            // полный документ (см. opsIndex).
            $drop = DB::table('board_ops')->where('user_id', $user->id)
                ->orderByDesc('revision')->skip(self::SYNC_RETENTION_ROWS)->take(PHP_INT_MAX)->pluck('id');
            if ($drop->isNotEmpty()) {
                DB::table('board_ops')->whereIn('id', $drop)->delete();
            }
        });

        return response()->json(['revision' => $revision, 'ops' => $echoed]);
    }

    /**
     * @param array<string, mixed> $document
     * @return array<string, mixed>
     */
    private function withRevision(array $document, User $user): array
    {
        $document['rev'] = (int) $user->sync_revision;

        return $document;
    }
}
