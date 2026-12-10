import test from 'node:test';
import assert from 'node:assert/strict';
import { TaskStatus, type ITask } from '../src/types/task';
import type { BoardState } from '../src/domain/board/types';
import type { IAssignee } from '../src/types/assignee';
import { commitBoard, createHistory, undoBoard } from '../src/domain/board/history';
import { taskCommands, cloneTask } from '../src/domain/board/taskCommands';
import { boardCommands } from '../src/domain/board/trackCommands';
import { assigneeCommands, activeAssignees, insertAssigneeAt } from '../src/domain/board/assigneeCommands';
import { exportableBoard } from '../src/screens/TaskManager/model/boardSelectors';
import { decodeBoardDocument } from '../src/utils/boardCodec';
import { serializeBoard } from '../src/utils/boardStorage';
import { assigneeSectionKey, assigneeSectionValue, CUT_NONE_KEY } from '../src/utils/taskCuts';

function task(id: string, trackId = 'A', fields: Partial<ITask> = {}): ITask {
  return { id, trackId, title: id, description: '', status: TaskStatus.Open, createdAt: new Date('2026-10-20'), ...fields };
}
function board(tasks: ITask[] = [], assignees: BoardState['assignees'] = []): BoardState {
  return { tracks: [{ id: 'A', name: 'A' }, { id: 'B', name: 'B' }], tasks, tags: [], types: [], assignees, selections: [] };
}

const PEOPLE: IAssignee[] = [
  { id: 'asya', name: 'Ася', color: 'pink' },
  { id: 'vlad', name: 'Влад', color: 'red' },
];

test('id — идентичность: имена могут повторяться, переименование не трогает задачи', () => {
  const before = board([task('one', 'A', { assignees: ['p1', 'p2'] })],
    [{ id: 'p1', name: 'Ася' }, { id: 'p2', name: 'Ася' }]);
  // Однофамильцы — самостоятельные сущности; обе колонки видимы.
  assert.equal(activeAssignees(before).length, 2);
  const renamed = assigneeCommands.update('p1', { name: 'Ося' })(before);
  assert.deepEqual(renamed.tasks[0].assignees, ['p1', 'p2'], 'значения задач не переписываются');
  assert.deepEqual(renamed.assignees.map((item) => item.name), ['Ося', 'Ася']);
  // Пустое имя не затирает сущность.
  const blank = assigneeCommands.update('p1', { name: '   ' })(renamed);
  assert.equal(blank.assignees[0].name, 'Ося');
});

test('создание, правка и портрет — одна правка одна undo-точка', () => {
  const before = createHistory(board());
  const created = commitBoard(before, assigneeCommands.create({ id: 'p1', name: 'Ася', color: 'pink' }), 'createAssignee');
  assert.deepEqual(created.board.assignees, [{ id: 'p1', name: 'Ася', color: 'pink' }]);
  assert.equal(created.past.length, 1);
  const edited = commitBoard(created, assigneeCommands.update('p1', { name: 'Ося', avatar: 'data:image/png;base64,x' }), 'updateAssignee');
  assert.deepEqual(edited.board.assignees, [{ id: 'p1', name: 'Ося', color: 'pink', avatar: 'data:image/png;base64,x' }]);
  assert.deepEqual(undoBoard(edited)!.history.board, created.board);
});

test('снятие исполнителя оставляет задачи в треках и чистит пустые списки', () => {
  const before = board([task('one', 'A', { assignees: ['p1', 'p2'] }), task('two', 'B', { assignees: ['p1'] })],
    [{ id: 'p1', name: 'Ася' }, { id: 'p2', name: 'Влад' }]);
  const next = assigneeCommands.strip('p1')(before);
  assert.deepEqual(next.tasks[0].assignees, ['p2']);
  assert.equal(next.tasks[1].assignees, undefined);
});

test('архив задач исполнителя глобален: затрагивает и исключённые из разрезов треки', () => {
  const before = board([task('one', 'A', { assignees: ['p1'] }),
    task('hidden', 'B', { assignees: ['p1'] }), task('closed', 'A', { assignees: ['p1'], status: TaskStatus.Closed }),
    task('archived', 'A', { assignees: ['p1'], archived: true })], [{ id: 'p1', name: 'Ася' }]);
  before.tracks[1].excludedFromCuts = true;
  const next = assigneeCommands.archiveTasks('p1')(before);
  assert.equal(next.tasks.find((item) => item.id === 'hidden')!.archived, true);
  assert.equal(next.tasks.find((item) => item.id === 'one')!.archived, true);
  // Закрытые задачи исполнителя тоже архивируются — операция над всей сущностью.
  assert.equal(next.tasks.find((item) => item.id === 'closed')!.archived, true);
  assert.equal(next.tasks.find((item) => item.id === 'archived')!.archived, true);
  assert.equal(next.assignees[0].archived, undefined);
});

test('архив исполнителя снимает значение с задач, удаление архива дочищает сущности', () => {
  const before = board([task('one', 'A', { assignees: ['p1', 'p2'] })],
    [{ id: 'p1', name: 'Ася' }, { id: 'p2', name: 'Влад' }]);
  const archived = assigneeCommands.archive('p1')(before);
  assert.equal(archived.assignees[0].archived, true);
  assert.deepEqual(archived.tasks[0].assignees, ['p2']);
  // Повторная архивация и архивация неизвестного id — no-op.
  assert.equal(assigneeCommands.archive('p1')(archived), archived);
  assert.equal(assigneeCommands.archive('ghost')(before), before);
  const deleted = boardCommands.deleteArchive()(archived);
  assert.deepEqual(deleted.assignees, [{ id: 'p2', name: 'Влад' }]);
  assert.deepEqual(deleted.tasks[0].assignees, ['p2']);
});

test('дубль исполнителя копирует задачи с новым id и сохраняет данные', () => {
  const source: IAssignee = { id: 'p1', name: 'Ася', color: 'pink', avatar: 'data:image/png;base64,x' };
  const original: ITask & { futureNote: { deep: string[] } } = { ...task('one', 'A', { assignees: ['p1'] }), futureNote: { deep: ['value'] } };
  const before = board([original], [source]);
  const copy = { ...structuredClone(source), id: 'p2' };
  const copiedTask = { ...cloneTask(original, 'copy'), assignees: ['p2'] };
  const next = assigneeCommands.duplicate(copy, [copiedTask as ITask], 0)(before);
  const copiedAssignee = next.assignees.find((item) => item.id === 'p2');
  assert.deepEqual(next.assignees.map((item) => item.id), ['p2', 'p1']);
  assert.equal(copiedAssignee?.color, 'pink');
  assert.equal(copiedAssignee?.avatar, 'data:image/png;base64,x');
  const copied = next.tasks.find((item) => item.id === 'copy') as typeof original;
  assert.deepEqual(copied.futureNote, original.futureNote);
  assert.notEqual(copied.futureNote, original.futureNote);
  assert.deepEqual(copied.assignees, ['p2']);
});

test('дубль-ярлык: копия сущности, задачи получают дополнительного исполнителя, задачи не копируются', () => {
  const before = board([
    task('one', 'A', { assignees: ['p1', 'p2'] }),
    task('two', 'B', { assignees: ['p1'] }),
    task('clean', 'A', { assignees: ['p2'] }),
    task('closed', 'A', { assignees: ['p1'], status: TaskStatus.Closed }),
    task('archived', 'A', { assignees: ['p1'], archived: true }),
    task('hidden', 'B', { assignees: ['p1'] }),
  ], [{ id: 'p1', name: 'Ася', color: 'pink' as const }, { id: 'p2', name: 'Влад' }]);
  before.tracks[1].excludedFromCuts = true;
  const copy = { ...structuredClone(before.assignees[0]), id: 'p3' };
  const next = assigneeCommands.shortcutDuplicate(copy, 'p1', 0)(before);
  // Сущность-копия встала по индексу, оформление сохранено.
  assert.deepEqual(next.assignees.map((item) => item.id), ['p3', 'p1', 'p2']);
  assert.equal(next.assignees[0].color, 'pink');
  // Задачи — те же сущности: новых id нет, копия дописана в конец.
  assert.deepEqual(next.tasks.map((item) => item.id), before.tasks.map((item) => item.id));
  assert.deepEqual(next.tasks[0].assignees, ['p1', 'p2', 'p3']);
  assert.deepEqual(next.tasks[1].assignees, ['p1', 'p3']);
  // Задачи без исполнителя и задачи вне оригинала не изменены.
  assert.equal(next.tasks[2], before.tasks[2]);
  // Исключённые из разрезов треки и закрытые (не архив) задачи охвачены
  // глобально; архив задач исполнителя ярлык не получает.
  assert.deepEqual(next.tasks[3].assignees, ['p1', 'p3']);
  assert.deepEqual(next.tasks[4].assignees, ['p1']);
  assert.deepEqual(next.tasks[5].assignees, ['p1', 'p3']);
  // Одна undo-точка.
  const history = commitBoard(createHistory(before), assigneeCommands.shortcutDuplicate(copy, 'p1', 0), 'shortcutDuplicateAssignee');
  assert.equal(history.past.length, 1);
  assert.deepEqual(undoBoard(history)!.history.board, before);
});

test('порядок исполнителей — физический, перенос не ломает архив; вставка по активному индексу', () => {
  const before = board([], [{ id: 'a', name: 'a' }, { id: 'b', name: 'b', archived: true }, { id: 'c', name: 'c' }]);
  const moved = assigneeCommands.move('c', 0)(before);
  // Архивная сущность остаётся на своём физическом месте.
  assert.deepEqual(moved.assignees.map((item) => item.id), ['c', 'b', 'a']);

  const list = [{ id: 'a', name: 'a', archived: true }, { id: 'b', name: 'b' }];
  // Вставка по индексу активной ленты: индекс 0 — перед первым активным.
  assert.deepEqual(insertAssigneeAt(list, { id: 'c', name: 'c' }, 0, true).map((item) => item.id), ['a', 'c', 'b']);
  assert.deepEqual(insertAssigneeAt(list, { id: 'c', name: 'c' }, 1, true).map((item) => item.id), ['a', 'b', 'c']);
});

test('объединение задач объединяет исполнителей по id без повторов', () => {
  const before = board([
    task('target', 'A', { assignees: ['p1', 'p2'] }),
    task('source', 'A', { assignees: ['p2', 'p3'] }),
  ], [{ id: 'p1', name: 'Ася' }, { id: 'p2', name: 'Влад' }, { id: 'p3', name: 'Оля' }]);
  const merged = taskCommands.merge('source', 'target')(before);
  assert.deepEqual(merged.tasks.find((item) => item.id === 'target')!.assignees, ['p1', 'p2', 'p3']);
  assert.equal(merged.tasks.find((item) => item.id === 'source'), undefined);
  assert.deepEqual(merged.assignees, before.assignees, 'справочник не трогается');
});

test('ключи секций кодируют id обратимо', () => {
  const key = assigneeSectionKey('p1');
  assert.equal(assigneeSectionValue(key), 'p1');
  assert.notEqual(key, CUT_NONE_KEY);
  assert.notEqual(key, assigneeSectionKey('p2'));
});

test('экспорт не содержит архивных исполнителей, а архивирование всего включает справочник', () => {
  const before = board([task('one', 'A', { assignees: ['p1'] })],
    [{ id: 'p1', name: 'Ася' }, { id: 'old', name: 'Старый', archived: true }]);
  assert.deepEqual(exportableBoard(before).assignees, [{ id: 'p1', name: 'Ася' }]);
  const all = boardCommands.archiveAll()(before);
  assert.deepEqual(all.assignees.map((item) => item.archived), [true, true]);
  assert.equal(all.tasks[0].archived, true);
});

test('полное удаление архива вычищает исполнителей из задач исключённых треков', () => {
  const before = board([task('one', 'B', { assignees: ['p1', 'p2'] })],
    [{ id: 'p1', name: 'Ася', archived: true }]);
  before.tracks[1].excludedFromCuts = true;
  const deleted = boardCommands.deleteArchive()(before);
  assert.deepEqual(deleted.assignees, []);
  assert.deepEqual(deleted.tasks[0].assignees, ['p2']);
});

test('кодек хранит справочник и отклоняет ссылки на неизвестных исполнителей', () => {
  const source = board([task('one', 'A', { assignees: ['asya'] })], PEOPLE);
  const decoded = decodeBoardDocument(JSON.parse(serializeBoard(source.tracks, source.tasks, source.tags, source.types, source.assignees)));
  assert.equal(decoded.ok, true);
  if (!decoded.ok) return;
  assert.deepEqual(decoded.board.assignees, PEOPLE);
  assert.deepEqual(decoded.board.tasks[0].assignees, ['asya']);

  const orphan = decodeBoardDocument(JSON.parse(serializeBoard(source.tracks,
    [task('one', 'A', { assignees: ['ghost'] })], source.tags, source.types, source.assignees)));
  assert.equal(orphan.ok, false);
  if (!orphan.ok) assert.deepEqual(orphan.issues.map((issue) => issue.code), ['assignee-reference']);

  // Некорректная сущность и повтор id отклоняют файл целиком.
  const bad = decodeBoardDocument({ version: 4, tracks: [{ id: 'A', name: 'A' }], tasks: [],
    tags: [], types: [], assignees: [{ id: '', name: 'Без имени' }] });
  assert.equal(bad.ok, false);
  const duplicate = decodeBoardDocument({ version: 4, tracks: [{ id: 'A', name: 'A' }], tasks: [],
    tags: [], types: [], assignees: [{ id: 'p1', name: 'Ася' }, { id: 'p1', name: 'Ася' }] });
  assert.equal(duplicate.ok, false);
});

test('кодек мигрирует имена исполнителей в id: сид совпадает по имени, прочие досоздаются', () => {
  const decoded = decodeBoardDocument({
  selections: [], tracks: [{ id: 'A', name: 'A' }],
    tasks: [
      { id: 'one', title: 'one', trackId: 'A', status: 'Open', createdAt: '2026-10-20', assignees: ['Ася', 'Пётр', 'ПЁТР'] },
      { id: 'two', title: 'two', trackId: 'A', status: 'Open', createdAt: '2026-10-20', assignee: 'Оля' },
    ] });
  assert.equal(decoded.ok, true);
  if (!decoded.ok) return;
  const byName = new Map(decoded.board.assignees.map((item) => [item.name, item]));
  // Сид с фиксированными id найден по имени; неизвестные имена досозданы
  // с точным написанием — «Пётр» и «ПЁТР» остаются двумя сущностями.
  assert.equal(byName.get('Ася')?.id, 'asya');
  assert.equal(byName.get('Оля')?.id, 'olya');
  assert.ok(byName.get('Пётр') && byName.get('ПЁТР') && byName.get('Пётр')!.id !== byName.get('ПЁТР')!.id);
  const one = decoded.board.tasks[0].assignees!;
  assert.deepEqual(one, ['asya', byName.get('Пётр')!.id, byName.get('ПЁТР')!.id]);
  assert.deepEqual(decoded.board.tasks[1].assignees, ['olya']);
  // Сидовая четвёрка присутствует полностью, с цветами палитры.
  assert.deepEqual(
    decoded.board.assignees.filter((item) => ['asya', 'vlad', 'olya', 'dima'].includes(item.id)),
    [
      { id: 'asya', name: 'Ася', color: 'pink' },
      { id: 'vlad', name: 'Влад', color: 'red' },
      { id: 'olya', name: 'Оля', color: 'cyan' },
      { id: 'dima', name: 'Дима', color: 'green' },
    ]);
});

test('кодек читает версии 1–3 одноразово: v4 файл не подсеивает и не мигрирует повторно', () => {
  const decoded = decodeBoardDocument({ version: 4, tracks: [{ id: 'A', name: 'A' }], tasks: [],
    tags: [], types: [], assignees: [{ id: 'p1', name: 'Пётр' }] });
  assert.equal(decoded.ok, true);
  if (!decoded.ok) return;
  assert.deepEqual(decoded.board.assignees, [{ id: 'p1', name: 'Пётр' }], 'справочник версии 4 сохранён как есть');

  // Файл версии 3 с исполнителями-именами мигрирует так же, как v1.
  const v3 = decodeBoardDocument({ version: 3, tracks: [{ id: 'A', name: 'A' }],
    tasks: [{ id: 'one', title: 'one', trackId: 'A', status: 'Open', createdAt: '2026-10-20', assignees: ['Ася'] }],
    tags: [], types: [{ name: 'Эпик' }] });
  assert.equal(v3.ok, true);
  if (!v3.ok) return;
  assert.equal(v3.board.version, 5);
  assert.deepEqual(v3.board.tasks[0].assignees, ['asya']);
});
