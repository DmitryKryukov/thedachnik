import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyDocumentKeys,
  BOARD_STORAGE_KEY,
  getRegistry,
  isDocumentConfirmed,
  loadBoard,
  onDocumentConfirmed,
  onSyncError,
  resetBoardLoad,
  saveBoard,
} from '../src/utils/boardRepository';
import {
  flushSyncOps,
  getSyncRevision,
  noteLocalPatch,
  syncRemoteTouched,
} from '../src/utils/syncTransport';
import type { SyncOp, SyncPatch } from '../src/utils/syncOps';
import type { BoardState } from '../src/domain/board/types';
import { TaskStatus, type ITask } from '../src/types/task';

// Репозиторий доски работает по сетевой модели: сервер авторитетен,
// localStorage — скоупенный по имени кэш. Fetch подменяется скриптованными
// ответами; document.cookie (CSRF-кука) — пустой.

type FetchCall = { url: string; method: string; body?: unknown };

interface ScriptedResponse { status: number; body?: unknown }

function harness(initial: Record<string, string> = {}, script: Array<ScriptedResponse | Error> = []) {
  // Мемоизация загрузки — на сессию; между тестами сбрасываем.
  resetBoardLoad();
  const values = new Map(Object.entries(initial));
  const calls: FetchCall[] = [];
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  } });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { cookie: '' } });
  Object.defineProperty(globalThis, 'fetch', { configurable: true, value: async (url: string | URL, init?: RequestInit) => {
    const entry = script.length ? script.shift() : undefined;
    calls.push({ url: String(url), method: init?.method ?? 'GET', body: decodeBody(init?.body as string | undefined) });
    if (entry instanceof Error) throw entry;
    const status = entry?.status ?? 200;
    return { ok: status < 400, status, json: async () => entry?.body };
  } });
  return { values, calls };
}

// PUT шлёт сам документ снимка (не строку хранилища): декодируем
// JSON-тело, чтобы ассерты сравнивали объект снимка.
function decodeBody(raw?: string): unknown {
  if (raw === undefined) return undefined;
  return JSON.parse(raw);
}

const session = 'dk_user';

// Фикстуры документов: v5 — реестр досок (то, что шлёт сервер), v4 —
// легаси-снимок одной доски (кэш/файлы старых версий).
const v4 = (board: object): unknown => ({
  version: 4, tracks: [], tasks: [], tags: [], types: [], assignees: [], ...board,
});

const v5 = (board: object = {}): unknown => ({
  version: 5,
  activeBoardId: 'legacy',
  boards: [{
    id: 'legacy', name: 'Задачи',
    tracks: [], tasks: [], tags: [], types: [], assignees: [], selections: [],
    ...board,
  }],
});

test('server board wins over scoped cache and the cache is rewritten', async () => {
  const scoped = 'dk_board:QA';
  const { calls } = harness({ [session]: JSON.stringify({ name: 'QA' }), [scoped]: JSON.stringify(v5({ tracks: [{ id: 'old', name: 'old' }] })) }, [
    { status: 200, body: v5({ tracks: [{ id: 'fresh', name: 'fresh' }] }) },
  ]);
  const result = await loadBoard();
  assert.equal(result.migrated, false);
  assert.equal(result.error, undefined);
  assert.equal(result.board.tracks[0].id, 'fresh');
  // Скоупенный кэш перезаписан серверным снимком: реестр v5 целиком.
  const cache = JSON.parse(String(localStorage.getItem(scoped)));
  assert.equal(cache.version, 5);
  assert.equal(cache.boards[0].tracks[0].id, 'fresh');
  assert.equal(calls.filter((call) => call.method === 'PUT').length, 0);
});

test('empty server uploads the scoped local board', async () => {
  const scoped = 'dk_board:QA';
  const local = v4({ tracks: [{ id: 'A', name: 'Огород' }], types: [{ name: 'Доработка' }] });
  const { values, calls } = harness({ [session]: JSON.stringify({ name: 'QA' }), [scoped]: JSON.stringify(local) }, [
    { status: 200, body: v5() },
  ]);
  const result = await loadBoard();
  assert.equal(result.migrated, false);
  assert.equal(result.board.tracks[0].id, 'A');
  const put = calls.find((call) => call.method === 'PUT');
  assert.ok(put);
  assert.equal((put.body as Record<string, unknown>).version, 5);
  const sent = (put.body as { boards: Array<Record<string, unknown>> }).boards[0];
  assert.equal((sent.tracks as Array<{ id: string }>)[0].id, 'A');
  assert.equal((sent.types as Array<{ name: string }>)[0].name, 'Доработка');
  const cache = JSON.parse(String(values.get(scoped)));
  assert.equal(cache.boards[0].tracks[0].id, 'A');
});

test('legacy unscooped board is claimed once by the first login and removed', async () => {
  const legacy = v4({
  selections: [], tracks: [{ id: 'B', name: 'Дом' }], tasks: [{ id: 't1', title: 'one', description: '', status: 'Open', createdAt: '2026-10-20T10:00:00.000Z', trackId: 'B' }] });
  const { values, calls } = harness({ [session]: JSON.stringify({ name: 'QA' }), [BOARD_STORAGE_KEY]: JSON.stringify(legacy) }, [
    { status: 200, body: v5() },
    { status: 200, body: v5() },
  ]);
  const result = await loadBoard();
  assert.equal(result.migrated, true);
  assert.equal(result.error, undefined);
  assert.equal(result.board.tracks[0].id, 'B');
  assert.ok(result.board.tasks[0].createdAt instanceof Date);
  const put = calls.find((call) => call.method === 'PUT');
  assert.ok(put);
  assert.equal(put.body && (put.body as Record<string, unknown>).version, 5);
  assert.equal(values.has(BOARD_STORAGE_KEY), false);
  assert.ok(values.has('dk_board:QA'));
  // Повторный вход: legacy уже удалён, сервер пуст — чистая доска.
  resetBoardLoad();
  const second = await loadBoard();
  assert.equal(second.migrated, false);
  assert.deepEqual(second.board.tracks, []);
});

test('unreachable server serves the scoped cache and surfaces the error', async () => {
  const scoped = 'dk_board:QA';
  const local = v4({ tracks: [{ id: 'C', name: 'C' }] });
  const { values } = harness({ [session]: JSON.stringify({ name: 'QA' }), [scoped]: JSON.stringify(local) }, [
    new Error('offline'),
  ]);
  const result = await loadBoard();
  assert.ok(result.error);
  assert.equal(result.board.tracks[0].id, 'C');
  assert.ok(values.has(scoped));
});

test('corrupt legacy data is preserved offline until explicit recovery', async () => {
  const raw = '{broken';
  const { values } = harness({ [session]: JSON.stringify({ name: 'QA' }), [BOARD_STORAGE_KEY]: raw }, [
    new Error('offline'),
  ]);
  const result = await loadBoard();
  assert.ok(result.error);
  const board: BoardState = { tasks: [], tracks: [], tags: [], types: [], assignees: [], selections: [] };
  // Восстановление пишет скоупенный кэш; битый legacy-ключ не трогается —
  // пустой fallback не затирает то, что не смогло прочитаться.
  assert.equal(saveBoard(board, true).ok, true);
  assert.equal(values.get(BOARD_STORAGE_KEY), raw);
  assert.ok(values.has('dk_board:QA'));
});

test('server save failure surfaces through saveBoard, recovery unlocks the key', async () => {
  const scoped = 'dk_board:QA';
  const raw = '{broken';
  const { values, calls } = harness({ [session]: JSON.stringify({ name: 'QA' }), [scoped]: raw }, [
    { status: 200, body: '{not-json'},
  ]);
  const result = await loadBoard();
  assert.ok(result.error);
  const board: BoardState = { tasks: [], tracks: [], tags: [], types: [], assignees: [], selections: [] };
  assert.equal(saveBoard(board).ok, false);
  assert.equal(values.get(scoped), raw);
  assert.equal(saveBoard(board, true).ok, true);
  assert.ok(values.has(scoped));
  // Recover шлёт восстановленный снимок немедленно (импорт).
  assert.equal(calls.filter((call) => call.method === 'PUT').length, 1);
});

test('серия правок уезжает одним пакетом операций doc.patch', async () => {
  const { calls } = harness({ [session]: JSON.stringify({ name: 'QA' }) }, [
    { status: 200, body: v5() },
    { status: 200, body: { revision: 1, full: true, document: v5({ tracks: [{ id: 'E', name: 'E' }] }) } },
  ]);
  await loadBoard();
  assert.deepEqual(calls.map((c) => c.method), ['GET']);
  const board: BoardState = { tasks: [], tracks: [{ id: 'D', name: 'D' }], tags: [], types: [], assignees: [], selections: [] };
  assert.equal(saveBoard(board).ok, true);
  const second: BoardState = { ...board, tracks: [{ id: 'E', name: 'E' }] };
  saveBoard(second);
  await new Promise((resolve) => setTimeout(resolve, 700));
  const posts = calls.filter((call) => call.method === 'POST');
  assert.equal(posts.length, 1, 'POST bodies: ' + JSON.stringify(posts.map((call) => call.body)));
  const ops = (posts[0].body as { ops: Array<Record<string, unknown>> }).ops;
  assert.ok(ops.length >= 2, 'обе правки в одном пакете: ' + JSON.stringify(ops));
  assert.equal(posts[0].url.endsWith('/api/board/ops'), true, 'операции уходят операционным API');
});

// Ошибки сети не теряют правки и не шумят пользователю (офлайн — тихий):
// очередь переживает сбой и уезжает следующим пакетом.
test('сетевая ошибка не теряет правки: пакет повторяется и доезжает', async () => {
  const { calls } = harness({ [session]: JSON.stringify({ name: 'QA' }) }, [
    { status: 200, body: v5() },
    new Error('network'),
    { status: 200, body: { revision: 1, full: true, document: v5({ tracks: [{ id: 'E', name: 'E' }] }) } },
  ]);
  const result = await loadBoard();
  assert.equal(result.error, undefined);
  const board: BoardState = { tasks: [], tracks: [{ id: 'D', name: 'D' }], tags: [], types: [], assignees: [], selections: [] };
  saveBoard(board);
  await new Promise((resolve) => setTimeout(resolve, 700));
  const second: BoardState = { ...board, tracks: [{ id: 'E', name: 'E' }] };
  saveBoard(second);
  await new Promise((resolve) => setTimeout(resolve, 700));
  const posts = calls.filter((call) => call.method === 'POST');
  assert.equal(posts.length, 2, 'повтор отправки после сетевой ошибки');
  const retryOps = (posts[1].body as { ops: Array<Record<string, unknown>> }).ops;
  assert.ok(retryOps.length >= 1, 'повторная отправка несёт и первую правку: ' + JSON.stringify(retryOps));
});

test('протухшая CSRF-кука (419) догружается и запрос повторяется', async () => {
  const failures: unknown[] = [];
  const { calls } = harness({ [session]: JSON.stringify({ name: 'QA' }) }, [
    { status: 200, body: v5() },
    { status: 419 },
    { status: 204 },
    { status: 200, body: { revision: 1, full: true, document: v5({ tracks: [{ id: 'D', name: 'D' }] }) } },
  ]);
  await loadBoard();
  await new Promise((resolve) => setTimeout(resolve, 20));
  const unsubscribe = onSyncError((error) => failures.push(error));
  saveBoard({ tasks: [], tracks: [{ id: 'D', name: 'D' }], tags: [], types: [], assignees: [], selections: [] });
  await new Promise((resolve) => setTimeout(resolve, 700));
  unsubscribe();
  // GET доски, POST операций (419), GET /api/csrf за свежей кукой и повтор.
  assert.deepEqual(calls.map((call) => call.method), ['GET', 'POST', 'GET', 'POST']);
  assert.ok(calls[2].url.endsWith('/api/csrf'));
  assert.equal(failures.length, 0);
});

// Первый вход нового пользователя: сервер подтверждает пустой реестр, но не
// ключи — локальная заглушка подтверждением не считается, «не найдено»
// молчит до выдачи ключей. Принятый сервером пакет операций подтверждает
// документ (AC-006): вместе с эхом ключи получают созданные строки.
test('пустой сервер не подтверждает заглушку, принятый пакет операций подтверждает документ', async () => {
  const empty = { version: 5, activeBoardId: '', boards: [] };
  const { calls } = harness({ [session]: JSON.stringify({ name: 'QA' }) }, [
    { status: 200, body: empty },
    { status: 200, body: { revision: 1, full: true, document: v5({ tracks: [{ id: 'E', name: 'E' }] }) } },
  ]);
  const result = await loadBoard();
  assert.equal(result.serverSynced, false);
  assert.equal(isDocumentConfirmed(), false, 'заглушка нового аккаунта не подтверждена');

  const confirmed: boolean[] = [];
  const unsubscribe = onDocumentConfirmed(() => confirmed.push(isDocumentConfirmed()));
  saveBoard({ tasks: [], tracks: [{ id: 'D', name: 'D' }], tags: [], types: [], assignees: [], selections: [] });
  await new Promise((resolve) => setTimeout(resolve, 700));
  unsubscribe();
  assert.deepEqual(confirmed, [true], 'принятый пакет операций подтверждает документ ровно один раз');
  assert.equal(isDocumentConfirmed(), true);
  assert.equal(calls.filter((call) => call.method === 'POST').length, 1);
});

// Ключи deep links: ответ PUT (200 + документ) назначает их только что
// созданным строкам, клиент применяет по id. Повторное применение того же
// ответа ничего не меняет (AC-001).
test('ответ PUT применяет ключи deep links по id и идемпотентен', async () => {
  const scoped = 'dk_board:QA';
  harness({ [session]: JSON.stringify({ name: 'QA' }) }, [{ status: 200, body: v5({
    tracks: [{ id: 'A', name: 'Огород' }],
    tasks: [{ id: 't1', title: 'Первая', description: '', status: 'Open', createdAt: '2026-11-03T10:00:00.000Z', trackId: 'A' }],
  }) }]);
  const result = await loadBoard();
  assert.equal(result.serverSynced, true);
  assert.equal(result.registry.boards[0].key, undefined);

  const response = {
    version: 5,
    activeBoardId: 'legacy',
    boards: [{
      id: 'legacy', name: 'Задачи', code: 'ZAD', number: 1, key: 'ZAD-1',
      tasks: [{ id: 't1', key: 'ZAD-1' }, { id: 't2', key: 'ZAD-2' }],
    }],
  };
  const applied = applyDocumentKeys(response);
  assert.equal(applied.boards[0].code, 'ZAD');
  assert.equal(applied.boards[0].number, 1);
  assert.equal(applied.boards[0].key, 'ZAD-1');
  assert.equal(applied.boards[0].tasks.find((task) => task.id === 't1')?.key, 'ZAD-1');
  assert.equal(applyDocumentKeys(response), applied);

  // Кэш переживает ответ: ключи не теряются между запусками.
  const cache = JSON.parse(String(localStorage.getItem(scoped)));
  assert.equal(cache.boards[0].key, 'ZAD-1');
  assert.equal(cache.boards[0].tasks[0].key, 'ZAD-1');
});

test('поздний ответ PUT применяет только ключи: локальные правки не теряются', async () => {
  harness({ [session]: JSON.stringify({ name: 'QA' }) }, [{ status: 200, body: v5({
    tracks: [{ id: 'A', name: 'Огород' }],
    tasks: [{ id: 't1', title: 'Первая', description: '', status: 'Open', createdAt: '2026-11-03T10:00:00.000Z', trackId: 'A' }],
  }) }]);
  await loadBoard();
  assert.equal(getRegistry().boards[0].tasks[0].title, 'Первая');
  // Правка после ухода запроса: её не должен затереть приехавший ответ.
  const edited: ITask = { id: 't1', title: 'Другое имя', description: '', status: TaskStatus.Open,
    createdAt: new Date('2026-11-03T10:00:00.000Z'), trackId: 'A' };
  saveBoard({ tasks: [edited], tracks: [], tags: [], types: [], assignees: [], selections: [] });
  applyDocumentKeys({
    version: 5,
    activeBoardId: 'legacy',
    boards: [{
      id: 'legacy', name: 'Задачи', code: 'ZAD', number: 1, key: 'ZAD-1',
      tasks: [{ id: 't1', key: 'ZAD-1' }],
    }],
  });
  const board = getRegistry().boards[0];
  assert.equal(board.tasks[0].title, 'Другое имя');
  assert.equal(board.tasks[0].key, 'ZAD-1');
});

const renamePatch = (name: string): SyncPatch => ({
  upserts: [{ scope: '', kind: 'board', id: 'legacy', fields: { name } }], deletes: [], orders: [],
});

const syncDoc = (rev: number, name: string) => Object.assign({}, v5({ name }) as object, { rev });
const ack = (revision: number, ops: unknown[]) => ({ status: 200, body: { revision, ops } });
const outboxKey = 'dk_sync_outbox:QA';

test('повреждённый патч и сбой восстановления сохраняют очередь и ревизию до удачного повтора', async () => {
  const broken = { id: 'bad', patch: { upserts: [], deletes: [], orders: [{ scope: 'legacy', list: 'tasks', ids: {} }] } };
  const { calls, values } = harness({ [session]: JSON.stringify({ name: 'QA' }) }, [
    { status: 200, body: syncDoc(1, 'Начало') },
    ack(2, [broken]), { status: 200, body: { rev: 2, boards: 'damaged' } },
    ack(2, [broken]), { status: 200, body: syncDoc(2, 'Восстановлено') },
  ]);
  await loadBoard();
  noteLocalPatch(renamePatch('Отправлено'));
  await flushSyncOps();
  assert.equal(getSyncRevision(), 1);
  assert.ok(values.has(outboxKey));
  await flushSyncOps();
  assert.equal(getSyncRevision(), 2);
  assert.equal(values.has(outboxKey), false);
  assert.equal(getRegistry().boards[0].name, 'Восстановлено');
  assert.deepEqual(calls.map((call) => call.method), ['GET', 'POST', 'GET', 'POST', 'GET']);
  assert.deepEqual(calls[1].body, calls[3].body);
});

test('ответ POST применяет полную историю и сохраняет локальную правку, сделанную во время запроса', async () => {
  const { values } = harness({ [session]: JSON.stringify({ name: 'QA' }) }, [
    { status: 200, body: syncDoc(4, 'Начало') },
  ]);
  await loadBoard();
  noteLocalPatch(renamePatch('Запрос'));
  const [echo] = JSON.parse(values.get(outboxKey)!) as SyncOp[];
  const agent = { id: 'agent', patch: {
    upserts: [{ scope: 'legacy', kind: 'track', id: 'a', fields: { name: 'Трек' } }], deletes: [], orders: [],
  } };
  Object.defineProperty(globalThis, 'fetch', { configurable: true, value: async () => ({
    ok: true, status: 200, json: async () => ({ revision: 6, ops: [agent, echo] }),
  }) });
  const sending = flushSyncOps();
  noteLocalPatch(renamePatch('Новая'));
  await sending;
  assert.equal(getSyncRevision(), 6);
  assert.equal(getRegistry().boards[0].name, 'Новая');
  assert.equal(getRegistry().boards[0].tracks[0].name, 'Трек');
  assert.equal(syncRemoteTouched({ scope: 'legacy', entity: 'track', id: 'a' }, 4), true);
  assert.equal(syncRemoteTouched({ scope: '', entity: 'board', id: 'legacy' }, 4), false);
  assert.equal(JSON.parse(values.get(outboxKey)!).length, 1);
  resetBoardLoad();
});

test('при разрыве истории POST принимает снимок и повторно накладывает несохранённые изменения', async () => {
  const { values } = harness({ [session]: JSON.stringify({ name: 'QA' }) }, [
    { status: 200, body: syncDoc(1, 'Начало') },
    { status: 200, body: { revision: 600, full: true, document: v5({ tracks: [{ id: 'a', name: 'Трек' }] }) } },
  ]);
  await loadBoard();
  noteLocalPatch(renamePatch('Запрос'));
  const sending = flushSyncOps();
  noteLocalPatch(renamePatch('Новая'));
  await sending;
  assert.equal(getSyncRevision(), 600);
  assert.equal(getRegistry().boards[0].name, 'Новая');
  assert.equal(getRegistry().boards[0].tracks[0].id, 'a');
  assert.equal(JSON.parse(values.get(outboxKey)!).length, 1);
  resetBoardLoad();
});
