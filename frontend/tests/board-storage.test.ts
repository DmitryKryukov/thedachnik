import test from 'node:test';
import assert from 'node:assert/strict';
import { TaskStatus, type ITask } from '../src/types/task';
import { parseBoardDetailed, parseBoard, serializeBoard } from '../src/utils/boardStorage';
import { loadTasksFromStorage, saveTasksToStorage, STORAGE_KEY } from '../src/utils/storage';
import { loadTracksFromStorage, saveTracksToStorage, TRACKS_STORAGE_KEY } from '../src/utils/tracksStorage';
import { allowStorageWrites } from '../src/utils/storageAdapter';

const track = {
  id: 'A', name: 'Трек', color: 'red', icon: 'rocket', archived: true,
  excludedFromCuts: true, completeOnMove: true,
} as const;
const assignee = { id: 'p1', name: 'Пётр' } as const;
const task: ITask = {
  id: 'task', title: 'Задача', description: '**Описание**', status: TaskStatus.Closed,
  createdAt: new Date('2026-10-24T12:00:00Z'), trackId: 'A', type: 'docs',
  priority: 'major', assignees: ['p1'], tags: ['None', 'empty:'], archived: true,
};

function mockStorage(initial: [string, string][] = []) {
  const values = new Map(initial);
  let writes = 0;
  allowStorageWrites(STORAGE_KEY);
  allowStorageWrites(TRACKS_STORAGE_KEY);
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { writes += 1; values.set(key, value); },
    },
  });
  return { values, writes: () => writes };
}

function withoutExpectedErrorLog<T>(callback: () => T): T {
  const original = console.error;
  console.error = () => {};
  try { return callback(); } finally { console.error = original; }
}

test('доска проходит полный roundtrip с полями автоматизации, архивом и датой', () => {
  const result = parseBoardDetailed(serializeBoard([track], [task], [], [], [assignee]));
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.board.tracks, [track]);
  assert.deepEqual(result.board.tasks, [task]);
  assert.deepEqual(result.board.assignees, [assignee]);
  assert.ok(result.board.tasks[0].createdAt instanceof Date);
});

test('legacy файл без версии мигрирует одиночного исполнителя, не меняя исходный JSON', () => {
  const raw = JSON.stringify({
  selections: [], tracks: [track], tasks: [{ ...task, assignees: undefined, assignee: 'Пётр' }] });
  const board = parseBoard(raw);
  // Имя legacy становится id сущности «Пётр», досозданной из задач;
  // сидовые четверо добавляются к справочнику.
  const migrated = board?.assignees.find((item) => item.name === 'Пётр');
  assert.ok(migrated);
  assert.deepEqual(board?.tasks[0].assignees, [migrated.id]);
  assert.ok(board?.assignees.some((item) => item.id === 'asya'));
  assert.equal(board?.version, 5);
  assert.equal(JSON.parse(raw).version, undefined);
});

test('мета доски (имя/иконка/цвет) проходит roundtrip и строго валидируется', () => {
  const raw = serializeBoard([track], [task], [], [], [assignee], undefined, [],
    { name: 'Мои Задачи', icon: 'task-list', color: 'red' });
  const result = parseBoardDetailed(raw);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.board.meta, { name: 'Мои Задачи', icon: 'task-list', color: 'red' });
  // Пустое имя, неизвестные иконка/цвет — ошибка всего файла.
  for (const meta of [{ name: '  ' }, { name: 'X', icon: 'nope' }, { name: 'X', color: 'nope' }]) {
    const broken = parseBoardDetailed(JSON.stringify({ version: 5, tracks: [], tasks: [], meta }));
    assert.equal(broken.ok, false);
    if (!broken.ok) assert.equal(broken.issues[0].path.startsWith('meta'), true);
  }
});

test('будущая, строковая и null версия файла отклоняются явно', () => {
  for (const version of [99, '1', null]) {
    const result = parseBoardDetailed(JSON.stringify({ version, tracks: [], tasks: [] }));
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.issues[0].code, 'version');
  }
});

test('повторы идентификаторов не создают частично загруженную доску', () => {
  for (const board of [
    {
  selections: [], tracks: [track, track], tasks: [task] },
    {
  selections: [], tracks: [track], tasks: [task, task] },
  ]) {
    const result = parseBoardDetailed(JSON.stringify(board));
    assert.equal(result.ok, false);
    if (!result.ok) assert.ok(result.issues.some((issue) => issue.code === 'duplicate-id'));
  }
});

test('неизвестный трек задачи отклоняется вместо молчаливого переназначения', () => {
  const result = parseBoardDetailed(JSON.stringify({
  selections: [], tracks: [track], tasks: [{ ...task, trackId: 'missing' }] }));
  assert.equal(result.ok, false);
  if (!result.ok) assert.deepEqual(result.issues.map((issue) => issue.code), ['track-reference']);
});

test('ошибки структуры, флагов и полей отклоняют импорт целиком с диагностикой', () => {
  for (const raw of [
    '{', 'null', JSON.stringify({
  selections: [], tracks: {}, tasks: [] }),
    JSON.stringify({
  selections: [], tracks: [{ ...track, completeOnMove: 'false' }], tasks: [] }),
    JSON.stringify({
  selections: [], tracks: [track], tasks: [task, { ...task, id: 'bad', createdAt: 'invalid' }] }),
  ]) {
    const result = parseBoardDetailed(raw);
    assert.equal(result.ok, false);
    if (!result.ok) assert.ok(result.issues.every((issue) => issue.message));
  }
  assert.deepEqual(parseBoardDetailed('{"tracks":[],"tasks":[]}'), {
    ok: true, fragment: 'board', board: {
      version: 5, tracks: [], tasks: [], tags: [],
      types: [
        { icon: 'new-component', name: 'Новый компонент' },
        { icon: 'improvement', name: 'Доработка' },
        { icon: 'tokens', name: 'Токены' },
        { icon: 'docs', name: 'Документация' },
        { icon: 'epic', name: 'Эпик' },
        { icon: 'other', name: 'Прочее' },
      ],
      assignees: [
        { id: 'asya', name: 'Ася', color: 'pink' },
        { id: 'vlad', name: 'Влад', color: 'red' },
        { id: 'olya', name: 'Оля', color: 'cyan' },
        { id: 'dima', name: 'Дима', color: 'green' },
      ],
    },
  });
});

test('чтение legacy storage не пишет и применяет тот же codec трека', () => {
  const storage = mockStorage([
    [TRACKS_STORAGE_KEY, JSON.stringify([track])],
    [STORAGE_KEY, JSON.stringify([task])],
  ]);
  assert.deepEqual(loadTracksFromStorage(), [track]);
  assert.deepEqual(loadTasksFromStorage([track]), [task]);
  assert.equal(storage.writes(), 0);
});

test('ошибка доступа при чтении обрабатывается и не разрешает перезаписать fallback', () => {
  const storage = mockStorage([[STORAGE_KEY, 'original'], [TRACKS_STORAGE_KEY, 'original']]);
  const original = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { ...original, getItem: () => { throw new Error('access denied'); } },
  });
  withoutExpectedErrorLog(() => {
    assert.deepEqual(loadTasksFromStorage([]), []);
    assert.deepEqual(loadTracksFromStorage(), []);
  });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: original });
  withoutExpectedErrorLog(() => {
    assert.equal(saveTasksToStorage([]).ok, false);
    assert.equal(saveTracksToStorage([]).ok, false);
  });
  assert.equal(storage.writes(), 0);
  assert.equal(storage.values.get(STORAGE_KEY), 'original');
});

test('повреждённый JSON и некорректные записи сохраняются до явного восстановления', () => {
  for (const raw of ['{', JSON.stringify([{ ...task, createdAt: 'invalid' }])]) {
    const storage = mockStorage([[STORAGE_KEY, raw]]);
    withoutExpectedErrorLog(() => {
      assert.deepEqual(loadTasksFromStorage([track]), []);
      assert.equal(saveTasksToStorage([]).ok, false);
    });
    assert.equal(storage.values.get(STORAGE_KEY), raw);
    assert.equal(storage.writes(), 0);
    allowStorageWrites(STORAGE_KEY);
    assert.equal(saveTasksToStorage([task]).ok, true);
    assert.equal(storage.writes(), 1);
  }
});

test('некорректный трек не отбрасывается с последующей потерей исходных записей', () => {
  const raw = JSON.stringify([track, { id: 'bad', name: 'Невалидный', archived: 'false' }]);
  const storage = mockStorage([[TRACKS_STORAGE_KEY, raw]]);
  withoutExpectedErrorLog(() => {
    assert.deepEqual(loadTracksFromStorage(), []);
    assert.equal(saveTracksToStorage([]).ok, false);
  });
  assert.equal(storage.values.get(TRACKS_STORAGE_KEY), raw);
});

test('ошибка записи возвращается вызывающему коду без изменения исходного снимка', () => {
  const raw = JSON.stringify([task]);
  const storage = mockStorage([[STORAGE_KEY, raw]]);
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { ...globalThis.localStorage, setItem: () => { throw new Error('quota'); } },
  });
  withoutExpectedErrorLog(() => assert.equal(saveTasksToStorage([]).ok, false));
  assert.equal(storage.values.get(STORAGE_KEY), raw);
});
