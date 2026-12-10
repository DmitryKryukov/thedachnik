import test from 'node:test';
import assert from 'node:assert/strict';
import { TaskStatus, type ITask } from '../src/types/task';
import type { BoardState } from '../src/domain/board/types';
import { commitBoard, createHistory, undoBoard } from '../src/domain/board/history';
import { taskCommands, cloneTask } from '../src/domain/board/taskCommands';
import { boardCommands } from '../src/domain/board/trackCommands';
import {
  ensureTagEntities, uniqueTagName, tagNameBase, tagCommands, completeAddedTag,
} from '../src/domain/board/tagCommands';
import { exportableBoard } from '../src/screens/TaskManager/model/boardSelectors';
import { decodeBoardDocument } from '../src/utils/boardCodec';
import { serializeBoard } from '../src/utils/boardStorage';
import { tagSectionKey, CUT_NONE_KEY } from '../src/utils/taskCuts';

function task(id: string, trackId = 'A', fields: Partial<ITask> = {}): ITask {
  return { id, trackId, title: id, description: '', status: TaskStatus.Open, createdAt: new Date('2026-10-20'), ...fields };
}
function board(tasks: ITask[] = [], tags: BoardState['tags'] = []): BoardState {
  return { tracks: [{ id: 'A', name: 'A' }, { id: 'B', name: 'B' }], tasks, tags, types: [], assignees: [], selections: [] };
}

test('имя тега — идентичность без регистра, числитель продолжает занятый номер', () => {
  assert.equal(uniqueTagName([{ name: 'Срочно' }], 'СРОЧНО'), 'СРОЧНО 2');
  assert.equal(uniqueTagName([{ name: 'Имя 2' }], 'Имя'), 'Имя');
  assert.equal(uniqueTagName([{ name: 'Имя 2' }], 'Имя 2'), 'Имя 3');
  assert.equal(uniqueTagName([{ name: 'Имя 2' }, { name: 'Имя 3' }], 'Имя 2'), 'Имя 4');
  assert.equal(uniqueTagName([], 'Свободно'), 'Свободно');
  assert.equal(tagNameBase('Отчёт 2'), 'Отчёт');
  assert.equal(tagNameBase('Отчёт'), 'Отчёт');
  // Архивные теги имена не блокируют — набор на входе.
  assert.equal(uniqueTagName([{ name: 'Срочно', archived: true }], 'Срочно'), 'Срочно');
});

test('сущности создаются для неизвестных тегов и не дублируются', () => {
  const before = board([task('one', 'A', { tags: ['Alpha'] })], [{ name: 'alpha', color: 'blue' }]);
  const next = ensureTagEntities(before, ['Alpha', 'beta', 'BETA']);
  assert.deepEqual(next.tags, [{ name: 'alpha', color: 'blue' }, { name: 'beta' }]);
  assert.equal(ensureTagEntities(before, ['Alpha']), before);
});

test('создание и правка задачи порождают сущности тегов', () => {
  const created = taskCommands.create(task('one', 'A', { tags: ['Сделать', 'сделать'] }))(board());
  assert.deepEqual(created.tags, [{ name: 'Сделать' }]);
  const updated = taskCommands.update('one', { title: 'one', description: '', type: 'new-component',
    priority: 'normal', assignees: [], tags: ['new-tag'] })(board([task('one', 'A', { tags: ['Сделать'] })], [{ name: 'Сделать' }]));
  assert.deepEqual(updated.tags, [{ name: 'Сделать' }, { name: 'new-tag' }]);
});

test('переименование тега переписывает задачи и уникализирует имя', () => {
  const before = board([task('one', 'A', { tags: ['Alpha', 'beta'] }), task('two', 'B', { tags: ['ALPHA'] })],
    [{ name: 'Alpha' }, { name: 'beta' }, { name: 'Alpha 2' }]);
  const renamed = tagCommands.update('Alpha', { name: 'alpha' })(before);
  // Тот же тег без учёта регистра — переименования нет.
  assert.deepEqual(renamed.tags, [{ name: 'Alpha' }, { name: 'beta' }, { name: 'Alpha 2' }]);
  const real = tagCommands.update('Alpha', { name: 'Alpha 3' })(before);
  assert.deepEqual(real.tags, [{ name: 'Alpha 3' }, { name: 'beta' }, { name: 'Alpha 2' }]);
  assert.deepEqual(real.tasks[0].tags, ['Alpha 3', 'beta']);
  assert.deepEqual(real.tasks[1].tags, ['Alpha 3']);
});

test('правка тега хранит оформление и автоматику, одна правка — одна undo-точка', () => {
  const before = createHistory(board([task('one', 'A', { tags: ['Alpha'] })], [{ name: 'Alpha' }]));
  const changed = commitBoard(before, tagCommands.update('Alpha', { name: 'Бета', color: 'pink', icon: 'flag', completeOnAdd: true }), 'updateTag');
  assert.deepEqual(changed.board.tags, [{ name: 'Бета', color: 'pink', icon: 'flag', completeOnAdd: true }]);
  assert.deepEqual(changed.board.tasks[0].tags, ['Бета']);
  assert.equal(changed.past.length, 1);
  assert.deepEqual(undoBoard(changed)!.history.board, before.board);
});

test('снятие тега оставляет задачи в треках и чистит пустые списки', () => {
  const before = board([task('one', 'A', { tags: ['alpha', 'beta'] }), task('two', 'B', { tags: ['ALPHA'] })]);
  const next = tagCommands.strip('Alpha')(before);
  assert.deepEqual(next.tasks[0].tags, ['beta']);
  assert.equal(next.tasks[1].tags, undefined);
});

test('архив задач тега глобален: затрагивает и исключённые из разрезов треки', () => {
  const before = board([task('one', 'A', { tags: ['alpha'] }),
    task('hidden', 'B', { tags: ['ALPHA'] }), task('closed', 'A', { tags: ['alpha'], status: TaskStatus.Closed }),
    task('archived', 'A', { tags: ['alpha'], archived: true })], [{ name: 'alpha' }]);
  before.tracks[1].excludedFromCuts = true;
  const next = tagCommands.archiveTasks('alpha')(before);
  assert.equal(next.tasks.find((item) => item.id === 'hidden')!.archived, true);
  assert.equal(next.tasks.find((item) => item.id === 'one')!.archived, true);
  // Закрытые задачи тега тоже архивируются — операция над всем тегом.
  assert.equal(next.tasks.find((item) => item.id === 'closed')!.archived, true);
  assert.equal(next.tasks.find((item) => item.id === 'archived')!.archived, true);
  assert.equal(next.tags[0].archived, undefined);
});

test('архив тега снимает значение с задач, удаление архива дочищает сущности', () => {
  const before = board([task('one', 'A', { tags: ['alpha', 'beta'] })], [{ name: 'alpha' }, { name: 'beta' }]);
  const archived = tagCommands.archive('alpha')(before);
  assert.equal(archived.tags[0].archived, true);
  assert.deepEqual(archived.tasks[0].tags, ['beta']);
  // Повторная архивация и архивация неизвестного имени — no-op.
  assert.equal(tagCommands.archive('alpha')(archived), archived);
  assert.equal(tagCommands.archive('ghost')(before), before);
  const deleted = boardCommands.deleteArchive()(archived);
  assert.deepEqual(deleted.tags, [{ name: 'beta' }]);
  assert.deepEqual(deleted.tasks[0].tags, ['beta']);
});

test('дубль тега копирует задачи с новым именем и сохраняет данные', () => {
  const source = { name: 'Alpha', color: 'pink' as const, completeOnAdd: true };
  const original: ITask & { futureNote: { deep: string[] } } = { ...task('one', 'A', { tags: ['Alpha'] }), futureNote: { deep: ['value'] } };
  const before = board([original], [source]);
  const copy = { ...structuredClone(source), name: 'Alpha 2' };
  const copiedTask = { ...cloneTask(original, 'copy'), tags: ['Alpha 2'] };
  const next = tagCommands.duplicate(copy, [copiedTask as ITask], 0)(before);
  const copiedTag = next.tags.find((tag) => tag.name === 'Alpha 2');
  assert.deepEqual(next.tags.map((tag) => tag.name), ['Alpha 2', 'Alpha']);
  assert.equal(copiedTag?.completeOnAdd, true);
  const copied = next.tasks.find((item) => item.id === 'copy') as typeof original;
  assert.deepEqual(copied.futureNote, original.futureNote);
  assert.notEqual(copied.futureNote, original.futureNote);
  assert.deepEqual(copied.tags, ['Alpha 2']);
});

test('дубль-ярлык: копия сущности, задачи получают дополнительный тег, задачи не копируются', () => {
  const before = board([
    task('one', 'A', { tags: ['Alpha', 'beta'] }),
    task('two', 'B', { tags: ['ALPHA'] }),
    task('clean', 'A', { tags: ['beta'] }),
    task('closed', 'A', { tags: ['alpha'], status: TaskStatus.Closed }),
    task('archived', 'A', { tags: ['alpha'], archived: true }),
    task('hidden', 'B', { tags: ['alpha'] }),
  ], [{ name: 'Alpha', color: 'pink' as const, completeOnAdd: true }, { name: 'beta' }]);
  before.tracks[1].excludedFromCuts = true;
  const copy = { ...structuredClone(before.tags[0]), name: 'Alpha 2' };
  const next = tagCommands.shortcutDuplicate(copy, 'Alpha', 0)(before);
  // Сущность-копия встала по индексу, оформление и автоматика сохранены.
  assert.deepEqual(next.tags.map((tag) => tag.name), ['Alpha 2', 'Alpha', 'beta']);
  assert.equal(next.tags[0].completeOnAdd, true);
  // Задачи — те же сущности: новых id нет, тег-копия дописан в конец.
  assert.deepEqual(next.tasks.map((item) => item.id), before.tasks.map((item) => item.id));
  assert.deepEqual(next.tasks[0].tags, ['Alpha', 'beta', 'Alpha 2']);
  assert.deepEqual(next.tasks[1].tags, ['ALPHA', 'Alpha 2']);
  // Задачи без тега и задачи вне оригинала не изменены.
  assert.equal(next.tasks[2], before.tasks[2]);
  // Исключённые из разрезов треки и закрытые (не архив) задачи охвачены
  // глобально; архив задач тега ярлык не получает.
  assert.deepEqual(next.tasks[3].tags, ['alpha', 'Alpha 2']);
  assert.deepEqual(next.tasks[4].tags, ['alpha']);
  assert.deepEqual(next.tasks[5].tags, ['alpha', 'Alpha 2']);
  // Одна undo-точка.
  const history = commitBoard(createHistory(before), tagCommands.shortcutDuplicate(copy, 'Alpha', 0), 'shortcutDuplicateTag');
  assert.equal(history.past.length, 1);
  assert.deepEqual(undoBoard(history)!.history.board, before);
});

test('порядок тегов — физический, перенос не ломает архив', () => {
  const before = board([], [{ name: 'a' }, { name: 'b', archived: true }, { name: 'c' }]);
  const moved = tagCommands.move('c', 0)(before);
  // Архивная сущность остаётся на своём физическом месте.
  assert.deepEqual(moved.tags.map((tag) => tag.name), ['c', 'b', 'a']);
});

test('автозавершение тега срабатывает на перенос и Cmd-добавление в одной undo-точке', () => {
  const cutTag = { key: tagSectionKey('Сделать'), title: 'Сделать' };
  const none = { key: CUT_NONE_KEY, title: 'Без тегов' };
  const before = board([task('one', 'A', { tags: ['beta'] })], [{ name: 'Сделать', completeOnAdd: true }, { name: 'beta' }]);

  const moved = commitBoard(createHistory(before), taskCommands.cutMove('one', 'tag', none, cutTag), 'cutValue');
  assert.equal(moved.board.tasks[0].status, TaskStatus.Closed);
  assert.deepEqual(moved.board.tasks[0].tags, ['beta', 'Сделать']);
  assert.equal(moved.past.length, 1);
  assert.deepEqual(undoBoard(moved)!.history.board, before);

  const added = taskCommands.cutAdd('one', 'tag', cutTag)(before);
  assert.equal(added.tasks[0].status, TaskStatus.Closed);
  assert.deepEqual(added.tasks[0].tags, ['beta', 'Сделать']);

  // Дубль по Alt автоматикой не отмечается.
  const duplicated = taskCommands.cutDuplicate(cloneTask(before.tasks[0], 'copy'), 'tag', none, cutTag)(before);
  assert.equal(duplicated.tasks.find((item) => item.id === 'copy')!.status, TaskStatus.Open);

  // Перестановка внутри колонки тега — не добавление: тег уже был.
  const resident = board([task('one', 'A', { tags: ['Сделать'] })], [{ name: 'Сделать', completeOnAdd: true }]);
  assert.equal(completeAddedTag(resident, resident.tasks, 'one', 'Сделать'), resident.tasks);
});

test('без автоматики перенос в колонку тега не закрывает задачу', () => {
  const cutTag = { key: tagSectionKey('Сделать'), title: 'Сделать' };
  const none = { key: CUT_NONE_KEY, title: 'Без тегов' };
  const before = board([task('one', 'A', { tags: ['beta'] })], [{ name: 'Сделать' }]);
  const moved = taskCommands.cutMove('one', 'tag', none, cutTag)(before);
  assert.equal(moved.tasks[0].status, TaskStatus.Open);
});

test('кодек читает версию 1: теги выводятся из задач по алфавиту, версия повышается', () => {
  const decoded = decodeBoardDocument({
  selections: [], tracks: [{ id: 'A', name: 'A' }],
    tasks: [{ id: 'one', title: 'one', trackId: 'A', status: 'Open', createdAt: '2026-10-20', tags: ['zeta', 'alpha', 'ZETA'] }] });
  assert.equal(decoded.ok, true);
  if (!decoded.ok) return;
  assert.equal(decoded.board.version, 5);
  assert.deepEqual(decoded.board.tags.map((tag) => tag.name), ['alpha', 'zeta']);
});

test('кодек читает версию 2: справочник сохраняется, неизвестные теги авто-создаются', () => {
  const source = board([task('one', 'A', { tags: ['known', 'unknown'] })],
    [{ name: 'known', color: 'blue', completeOnAdd: true }]);
  const encoded = serializeBoard(source.tracks, source.tasks, source.tags);
  const decoded = decodeBoardDocument(JSON.parse(encoded));
  assert.equal(decoded.ok, true);
  if (!decoded.ok) return;
  assert.deepEqual(decoded.board.tags, [{ name: 'known', color: 'blue', completeOnAdd: true }, { name: 'unknown' }]);
});

test('дубли справочника в файле автонумеруются без потери регистра', () => {
  const decoded = decodeBoardDocument({ version: 2, tracks: [{ id: 'A', name: 'A' }], tasks: [],
    tags: [{ name: 'Имя' }, { name: 'имя' }] });
  assert.equal(decoded.ok, true);
  if (!decoded.ok) return;
  assert.deepEqual(decoded.board.tags.map((tag) => tag.name), ['Имя', 'имя 2']);
});

test('экспорт не содержит архивных тегов, а архивирование всего включает справочник', () => {
  const before = board([task('one', 'A', { tags: ['alpha'] })], [{ name: 'alpha' }, { name: 'old', archived: true }]);
  assert.deepEqual(exportableBoard(before).tags, [{ name: 'alpha' }]);
  const all = boardCommands.archiveAll()(before);
  assert.deepEqual(all.tags.map((tag) => tag.archived), [true, true]);
  assert.equal(all.tasks[0].archived, true);
});

test('полное удаление архива вычищает теги из задач исключённых треков', () => {
  const before = board([task('one', 'B', { tags: ['alpha', 'beta'] })], [{ name: 'alpha', archived: true }]);
  before.tracks[1].excludedFromCuts = true;
  const deleted = boardCommands.deleteArchive()(before);
  assert.deepEqual(deleted.tags, []);
  assert.deepEqual(deleted.tasks[0].tags, ['beta']);
});
