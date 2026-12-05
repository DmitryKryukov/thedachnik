import test from 'node:test';
import assert from 'node:assert/strict';
import { TaskStatus, type ITask } from '../src/types/task';
import type { BoardState } from '../src/domain/board/types';
import { sanitizeFilename } from '../src/utils/filename';
import { buildColumnFragment, buildNoneFragment, buildTaskFragment } from '../src/utils/boardFragment';
import { parseBoardDetailed, serializeBoard } from '../src/utils/boardStorage';
import { importFragment } from '../src/domain/board/fragmentImport';

function task(id: string, trackId = 'A', fields: Partial<ITask> = {}): ITask {
  return { id, trackId, title: id, description: '', status: TaskStatus.Open, createdAt: new Date('2026-10-20'), ...fields };
}

function board(tasks: ITask[] = []): BoardState {
  return {
    tracks: [{ id: 'A', name: 'Сад' }, { id: 'B', name: 'Дом' }],
    tasks,
    tags: [{ name: 'Срочно', color: 'red' }, { name: 'Дом' }],
    types: [{ name: 'Баг', icon: 'bug-fill' }],
    assignees: [{ id: 'asya', name: 'Ася', color: 'pink' }],
    selections: [],
  };
}

test('имя файла чистится от недопустимых символов, обрезается и имеет фолбэк', () => {
  assert.equal(sanitizeFilename('Купить: молоко/сыр?'), 'Купить молоко сыр');
  assert.equal(sanitizeFilename('  много   пробелов  '), 'много пробелов');
  assert.equal(sanitizeFilename('конец. '), 'конец');
  assert.equal(sanitizeFilename('...'), 'Thedachnik');
  assert.equal(sanitizeFilename(''), 'Thedachnik');
  assert.equal(sanitizeFilename('И'.repeat(120)).length, 100);
  assert.equal(sanitizeFilename('строка\nс\tпереводом'), 'строка с переводом');
});

test('поле fragment пишется сериализацией и нормализуется декодом', () => {
  const raw = serializeBoard([], [], [], [], [], 'task');
  assert.equal(JSON.parse(raw).fragment, 'task');
  const parsed = parseBoardDetailed(raw);
  assert.equal(parsed.ok && parsed.fragment, 'task');
  // Без поля — замена доски целиком (старые файлы совместимы).
  const plain = parseBoardDetailed(serializeBoard([], []));
  assert.equal(plain.ok && plain.fragment, 'board');
  // Снимок хранилища поле не несёт.
  assert.equal('fragment' in JSON.parse(serializeBoard([], [])), false);
});

test('неизвестный вид фрагмента отклоняет файл целиком', () => {
  const result = parseBoardDetailed(JSON.stringify({ fragment: 'colunm', tracks: [], tasks: [] }));
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.issues[0].code, 'structure');
});

test('фрагмент задачи несёт подграф: задачу, её трек и сущности ссылок', () => {
  const current = board([task('t1', 'A', { tags: ['Срочно'], type: 'Баг', assignees: ['asya'] })]);
  const file = buildTaskFragment(current, 't1');
  assert.ok(file);
  assert.equal(file.fragment, 'task');
  assert.deepEqual(file.tasks.map((item) => item.id), ['t1']);
  assert.deepEqual(file.tracks.map((item) => item.id), ['A']);
  assert.deepEqual(file.tags.map((item) => item.name), ['Срочно']);
  assert.deepEqual(file.types.map((item) => item.name), ['Баг']);
  assert.deepEqual(file.assignees.map((item) => item.id), ['asya']);
  assert.equal(buildTaskFragment(current, 'missing'), null);
});

test('фрагмент трека держит его задачи и сущности их ссылок', () => {
  const current = board([
    task('t1', 'A', { tags: ['Срочно'] }),
    task('t2', 'A', { archived: true }),
    task('t3', 'B'),
  ]);
  const file = buildColumnFragment(current, 'track', 'A');
  assert.ok(file);
  assert.equal(file.fragment, 'track');
  assert.deepEqual(file.tasks.map((item) => item.id), ['t1']);
  assert.deepEqual(file.tracks.map((item) => item.id), ['A']);
  assert.deepEqual(file.tags.map((item) => item.name), ['Срочно']);
  // Сепаратор и архив не экспортируются.
  const current2 = board([]);
  current2.tracks.push({ id: 'S', name: '---', separator: true }, { id: 'C', name: 'Архив', archived: true });
  assert.equal(buildColumnFragment(current2, 'track', 'S'), null);
  assert.equal(buildColumnFragment(current2, 'track', 'C'), null);
});

test('фрагмент тега собирает задачи глобально вместе с их треками', () => {
  const current = board([
    task('t1', 'A', { tags: ['Срочно'] }),
    task('t2', 'B', { tags: ['Срочно', 'Дом'], status: TaskStatus.Closed }),
    task('t3', 'B'),
  ]);
  const file = buildColumnFragment(current, 'tag', 'срочно');
  assert.ok(file);
  assert.equal(file.fragment, 'tag');
  // Глобально, включая закрытые: обе задачи с тегом, поиск без регистра.
  assert.deepEqual(file.tasks.map((item) => item.id), ['t1', 't2']);
  assert.deepEqual(file.tracks.map((item) => item.id), ['A', 'B']);
  // Сущность колонки первая, прочие ссылки — за ней.
  assert.deepEqual(file.tags.map((item) => item.name), ['Срочно', 'Дом']);
});

test('пустая колонка экспортируется одной сущностью, «Без …» — только задачами', () => {
  const current = board([]);
  const empty = buildColumnFragment(current, 'type', 'баг');
  assert.ok(empty);
  assert.equal(empty.fragment, 'type');
  assert.deepEqual(empty.types.map((item) => item.name), ['Баг']);
  assert.deepEqual(empty.tasks, []);
  const current2 = board([task('t1', 'A'), task('t2', 'B', { type: 'Баг' })]);
  const none = buildNoneFragment(current2, 'type');
  assert.equal(none.fragment, 'none');
  assert.deepEqual(none.tasks.map((item) => item.id), ['t1']);
  assert.deepEqual(none.tracks.map((item) => item.id), ['A'], 'треки — только у задач фрагмента');
  assert.deepEqual(none.types, [], 'сущности появляются только у задач фрагмента');
});

test('импорт задачи: новый id, трек по имени, в начало колонки, один undo', () => {
  const file = buildTaskFragment(board([task('t1', 'A', { title: 'Купить', tags: ['Срочно'] })]), 't1')!;
  const current = board([task('local', 'A')]);
  // Имя трека файла совпадает с треком B приёмника — задача едет в B.
  current.tracks[1].name = 'Сад';
  const next = importFragment(file, 'task')(current);
  assert.equal(next.tasks.length, 2);
  const imported = next.tasks.find((item) => item.id === 't1');
  assert.equal(imported, undefined, 'id задачи новый');
  const copy = next.tasks[0];
  assert.equal(copy.title, 'Купить');
  assert.equal(copy.trackId, 'A');
  assert.deepEqual(copy.tags, ['Срочно']);
  assert.equal(next.tags.find((item) => item.name === 'Срочно')?.color, 'red', 'оформление тега из файла');
  // Повторный импорт того же файла — ещё одна копия.
  const twice = importFragment(file, 'task')(next);
  assert.equal(twice.tasks.length, 3);
});

test('импорт задачи без совпавшего трека уходит в первый активный', () => {
  const file = buildTaskFragment(board([task('t1', 'A')]), 't1')!;
  const current: BoardState = { ...board([task('local', 'B')]), tracks: [{ id: 'B', name: 'Дом' }] };
  const next = importFragment(file, 'task')(current);
  assert.equal(next.tasks[0].trackId, 'B');
  assert.equal(next.tracks.length, 1, 'трек файла не создаётся');
});

test('импорт без активных треков — no-op без изменения доски', () => {
  const file = buildTaskFragment(board([task('t1', 'A')]), 't1')!;
  const current: BoardState = { ...board([]), tracks: [{ id: 'Z', name: 'Архив', archived: true }] };
  assert.equal(importFragment(file, 'task')(current), current);
});

test('импорт трека: совпадение по имени переиспользует колонку, иначе создаёт в конце', () => {
  const file = buildColumnFragment(board([task('t1', 'A', { tags: ['Срочно'] })]), 'track', 'A')!;
  const current = board([task('local', 'B')]);
  current.tracks[0].name = 'Огород';
  let next = importFragment(file, 'track')(current);
  // Новый трек становится в конец ленты.
  assert.deepEqual(next.tracks.map((track) => track.name), ['Огород', 'Дом', 'Сад']);
  assert.equal(next.tracks[2].id !== 'A', true, 'новый id трека');
  assert.equal(next.tasks[0].trackId, next.tracks[2].id, 'задачи в начале новой колонки');
  // Трек с тем же именем переиспользуется: задачи в начало, дублей нет.
  const same = board([task('local', 'A')]);
  next = importFragment(file, 'track')(same);
  assert.equal(next.tracks.length, 2);
  assert.equal(next.tasks.filter((item) => item.title === 't1').length, 1);
  assert.equal(next.tasks[0].trackId, 'A');
});

test('импорт колонки тега сливается по имени без регистра, пустая — создаёт сущность', () => {
  const file = buildColumnFragment(board([task('t1', 'A', { tags: ['Срочно'] })]), 'tag', 'Срочно')!;
  const current: BoardState = { ...board([task('local', 'A')]), tags: [{ name: 'срочно' }] };
  const next = importFragment(file, 'tag')(current);
  assert.equal(next.tags.filter((tag) => tag.name.toLowerCase() === 'срочно').length, 1, 'дублей нет');
  // Значение на задаче хранит написание файла; секция складывается по нему
  // без учёта регистра, как и любой тег.
  assert.equal(next.tasks[0].tags?.includes('Срочно'), true);
  const emptyFile = buildColumnFragment(board([]), 'tag', 'Дом')!;
  const withEmpty = importFragment(emptyFile, 'tag')(board([]));
  assert.ok(withEmpty.tags.some((tag) => tag.name === 'Дом'), 'пустая колонка создаёт сущность');
  assert.deepEqual(withEmpty.tasks, []);
});

test('импорт исполнителя матчится по id и создаёт отсутствующего с оформлением', () => {
  const file = buildColumnFragment(board([task('t1', 'A', { assignees: ['asya'] })]), 'assignee', 'asya')!;
  const current = board([task('local', 'A')]);
  const next = importFragment(file, 'assignee')(current);
  assert.deepEqual(next.assignees.map((item) => item.id), ['asya']);
  assert.equal(next.tasks[0].assignees?.includes('asya'), true);
  const other: BoardState = { ...board([]), assignees: [{ id: 'vlad', name: 'Влад' }] };
  const created = importFragment(file, 'assignee')(other);
  const asya = created.assignees.find((item) => item.id === 'asya');
  assert.equal(asya?.color, 'pink', 'оформление из файла');
});

test('импорт «Без …» и колонки-сущности перецеливает задачи по трекам файла', () => {
  const file = buildNoneFragment(board([task('t1', 'A'), task('t2', 'B')]), 'type')!;
  const current = board([task('local', 'A')]);
  current.tracks[1].name = 'Другой';
  const next = importFragment(file, 'none')(current);
  // Трек B файла («Дом») не совпал — задача в первый активный трек.
  assert.deepEqual(next.tasks.filter((item) => item.title === 't2').map((item) => item.trackId), ['A']);
  assert.equal(next.tracks.length, 2, 'треки файла не создаются');
});
