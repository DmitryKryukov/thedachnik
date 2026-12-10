import test from 'node:test';
import assert from 'node:assert/strict';
import { TaskStatus, type ITask } from '../src/types/task';
import type { BoardState } from '../src/domain/board/types';
import { commitBoard, createHistory, undoBoard } from '../src/domain/board/history';
import { taskCommands, cloneTask } from '../src/domain/board/taskCommands';
import { boardCommands } from '../src/domain/board/trackCommands';
import {
  ensureTypeEntities, uniqueTypeName, typeNameBase, typeCommands, completeAddedType,
} from '../src/domain/board/typeCommands';
import { exportableBoard } from '../src/screens/TaskManager/model/boardSelectors';
import { decodeBoardDocument } from '../src/utils/boardCodec';
import { serializeBoard } from '../src/utils/boardStorage';
import { seedTypes, isLegacyTypeValue } from '../src/utils/typeSeed';
import { typeSectionKey, CUT_NONE_KEY } from '../src/utils/taskCuts';

function task(id: string, trackId = 'A', fields: Partial<ITask> = {}): ITask {
  return { id, trackId, title: id, description: '', status: TaskStatus.Open, createdAt: new Date('2026-10-20'), ...fields };
}
function board(tasks: ITask[] = [], types: BoardState['types'] = []): BoardState {
  return { tracks: [{ id: 'A', name: 'A' }, { id: 'B', name: 'B' }], tasks, tags: [], types, assignees: [], selections: [] };
}

test('имя типа — идентичность без регистра, числитель продолжает занятый номер', () => {
  assert.equal(uniqueTypeName([{ name: 'Эпик' }], 'ЭПИК'), 'ЭПИК 2');
  assert.equal(uniqueTypeName([{ name: 'Имя 2' }], 'Имя'), 'Имя');
  assert.equal(uniqueTypeName([{ name: 'Имя 2' }], 'Имя 2'), 'Имя 3');
  assert.equal(uniqueTypeName([{ name: 'Имя 2' }, { name: 'Имя 3' }], 'Имя 2'), 'Имя 4');
  assert.equal(uniqueTypeName([], 'Свободно'), 'Свободно');
  assert.equal(typeNameBase('Отчёт 2'), 'Отчёт');
  assert.equal(typeNameBase('Отчёт'), 'Отчёт');
  // Архивные типы имена не блокируют — набор на входе.
  assert.equal(uniqueTypeName([{ name: 'Эпик', archived: true }], 'Эпик'), 'Эпик');
});

test('сущности создаются для неизвестных типов и не дублируются', () => {
  const before = board([task('one', 'A', { type: 'Эпик' })], [{ name: 'эпик', color: 'blue' }]);
  const next = ensureTypeEntities(before, ['Эпик', 'Токены']);
  assert.deepEqual(next.types, [{ name: 'эпик', color: 'blue' }, { name: 'Токены' }]);
  assert.equal(ensureTypeEntities(before, ['Эпик']), before);
});

test('создание и правка задачи порождают сущности типов', () => {
  const created = taskCommands.create(task('one', 'A', { type: 'Доработка' }))(board());
  assert.deepEqual(created.types, [{ name: 'Доработка' }]);
  const updated = taskCommands.update('one', { title: 'one', description: '', type: 'epic',
    priority: 'normal', assignees: [], tags: [] })(board([task('one', 'A', { type: 'Доработка' })], [{ name: 'Доработка' }]));
  assert.deepEqual(updated.types, [{ name: 'Доработка' }, { name: 'epic' }]);
});

test('переименование типа переписывает задачи и уникализирует имя', () => {
  const before = board([task('one', 'A', { type: 'Эпик' }), task('two', 'B', { type: 'ЭПИК' })],
    [{ name: 'Эпик' }, { name: 'Прочее' }]);
  // Тот же тип без учёта регистра — переименования нет.
  const same = typeCommands.update('Эпик', { name: 'эпик' })(before);
  assert.deepEqual(same.types, [{ name: 'Эпик' }, { name: 'Прочее' }]);
  const real = typeCommands.update('Эпик', { name: 'Эпик 2' })(before);
  assert.deepEqual(real.types, [{ name: 'Эпик 2' }, { name: 'Прочее' }]);
  assert.deepEqual(real.tasks.map((item) => item.type), ['Эпик 2', 'Эпик 2']);
});

test('правка типа хранит оформление и автоматику, одна правка — одна undo-точка', () => {
  const before = createHistory(board([task('one', 'A', { type: 'Эпик' })], [{ name: 'Эпик' }]));
  const changed = commitBoard(before, typeCommands.update('Эпик', { name: 'Бета', color: 'pink', icon: 'flag', completeOnAdd: true }), 'updateType');
  assert.deepEqual(changed.board.types, [{ name: 'Бета', color: 'pink', icon: 'flag', completeOnAdd: true }]);
  assert.deepEqual(changed.board.tasks[0].type, 'Бета');
  assert.equal(changed.past.length, 1);
  assert.deepEqual(undoBoard(changed)!.history.board, before.board);
});

test('снятие типа оставляет задачи в треках и чистит поле', () => {
  const before = board([task('one', 'A', { type: 'Эпик' }), task('two', 'B', { type: 'ЭПИК' })]);
  const next = typeCommands.strip('Эпик')(before);
  assert.equal(next.tasks[0].type, undefined);
  assert.equal(next.tasks[1].type, undefined);
});

test('архив задач типа глобален: затрагивает и исключённые из разрезов треки', () => {
  const before = board([task('one', 'A', { type: 'Эпик' }),
    task('hidden', 'B', { type: 'ЭПИК' }), task('closed', 'A', { type: 'Эпик', status: TaskStatus.Closed }),
    task('archived', 'A', { type: 'Эпик', archived: true })], [{ name: 'Эпик' }]);
  before.tracks[1].excludedFromCuts = true;
  const next = typeCommands.archiveTasks('Эпик')(before);
  assert.equal(next.tasks.find((item) => item.id === 'hidden')!.archived, true);
  assert.equal(next.tasks.find((item) => item.id === 'one')!.archived, true);
  // Закрытые задачи типа тоже архивируются — операция над всем типом.
  assert.equal(next.tasks.find((item) => item.id === 'closed')!.archived, true);
  assert.equal(next.tasks.find((item) => item.id === 'archived')!.archived, true);
  assert.equal(next.types[0].archived, undefined);
});

test('архив типа снимает значение с задач, удаление архива дочищает сущности', () => {
  const before = board([task('one', 'A', { type: 'Эпик' })], [{ name: 'Эпик' }, { name: 'Прочее' }]);
  const archived = typeCommands.archive('Эпик')(before);
  assert.equal(archived.types[0].archived, true);
  assert.equal(archived.tasks[0].type, undefined);
  // Повторная архивация и архивация неизвестного имени — no-op.
  assert.equal(typeCommands.archive('Эпик')(archived), archived);
  assert.equal(typeCommands.archive('ghost')(before), before);
  const deleted = boardCommands.deleteArchive()(archived);
  assert.deepEqual(deleted.types, [{ name: 'Прочее' }]);
  assert.equal(deleted.tasks[0].type, undefined);
});

test('дубль типа копирует задачи с новым именем и сохраняет данные', () => {
  const source = { name: 'Эпик', color: 'pink' as const, completeOnAdd: true };
  const original: ITask & { futureNote: { deep: string[] } } = { ...task('one', 'A', { type: 'Эпик' }), futureNote: { deep: ['value'] } };
  const before = board([original], [source]);
  const copy = { ...structuredClone(source), name: 'Эпик 2' };
  const copiedTask = { ...cloneTask(original, 'copy'), type: 'Эпик 2' };
  const next = typeCommands.duplicate(copy, [copiedTask as ITask], 0)(before);
  const copiedType = next.types.find((type) => type.name === 'Эпик 2');
  assert.deepEqual(next.types.map((type) => type.name), ['Эпик 2', 'Эпик']);
  assert.equal(copiedType?.completeOnAdd, true);
  const copied = next.tasks.find((item) => item.id === 'copy') as typeof original;
  assert.deepEqual(copied.futureNote, original.futureNote);
  assert.notEqual(copied.futureNote, original.futureNote);
  assert.equal(copied.type, 'Эпик 2');
});

test('порядок типов — физический, перенос не ломает архив', () => {
  const before = board([], [{ name: 'a' }, { name: 'b', archived: true }, { name: 'c' }]);
  const moved = typeCommands.move('c', 0)(before);
  // Архивная сущность остаётся на своём физическом месте.
  assert.deepEqual(moved.types.map((type) => type.name), ['c', 'b', 'a']);
});

test('автозавершение типа срабатывает на перенос в колонку в одной undo-точке', () => {
  const cutType = { key: typeSectionKey('Доработка'), title: 'Доработка' };
  const none = { key: CUT_NONE_KEY, title: 'Без типа' };
  const before = board([task('one', 'A')], [{ name: 'Доработка', completeOnAdd: true }]);

  const moved = commitBoard(createHistory(before), taskCommands.cutMove('one', 'type', none, cutType), 'cutValue');
  assert.equal(moved.board.tasks[0].status, TaskStatus.Closed);
  assert.equal(moved.board.tasks[0].type, 'Доработка');
  assert.equal(moved.past.length, 1);
  assert.deepEqual(undoBoard(moved)!.history.board, before);

  // Дубль по Alt автоматикой не отмечается.
  const duplicated = taskCommands.cutDuplicate(cloneTask(before.tasks[0], 'copy'), 'type', none, cutType)(before);
  assert.equal(duplicated.tasks.find((item) => item.id === 'copy')!.status, TaskStatus.Open);

  // Перестановка внутри колонки типа — не добавление: тип уже был.
  const resident = board([task('one', 'A', { type: 'Доработка' })], [{ name: 'Доработка', completeOnAdd: true }]);
  assert.equal(completeAddedType(resident, resident.tasks, 'one', 'Доработка'), resident.tasks);
});

test('без автоматики перенос в колонку типа не закрывает задачу', () => {
  const cutType = { key: typeSectionKey('Доработка'), title: 'Доработка' };
  const none = { key: CUT_NONE_KEY, title: 'Без типа' };
  const before = board([task('one', 'A')], [{ name: 'Доработка' }]);
  const moved = taskCommands.cutMove('one', 'type', none, cutType)(before);
  assert.equal(moved.tasks[0].status, TaskStatus.Open);
});

// У разреза «по типам» команд-драга нет на уровне UI: пилюля «Добавить …»
// не показывается, поле тип задаётся переносом в колонку (см. тест 11).

test('пустая доска засеивается шестью типами, значения enum маппятся в канонические имена', () => {
  assert.deepEqual(seedTypes().map((type) => type.name), ['Новый компонент', 'Доработка', 'Токены', 'Документация', 'Эпик', 'Прочее']);
  assert.equal(isLegacyTypeValue('new-component'), true);
  assert.equal(isLegacyTypeValue('Эпик'), false);
});

test('кодек читает версии 1 и 2: типы засеиваются, значения enum переписываются в имена', () => {
  const legacy = decodeBoardDocument({
  selections: [], tracks: [{ id: 'A', name: 'A' }],
    tasks: [{ id: 'one', title: 'one', trackId: 'A', status: 'Open', createdAt: '2026-10-20', type: 'new-component' }] });
  assert.equal(legacy.ok, true);
  if (!legacy.ok) return;
  assert.equal(legacy.board.version, 5);
  assert.deepEqual(legacy.board.types.map((type) => type.name), seedTypes().map((type) => type.name));
  assert.equal(legacy.board.tasks[0].type, 'Новый компонент');

  const v2 = decodeBoardDocument({ version: 2, tracks: [{ id: 'A', name: 'A' }],
    tasks: [{ id: 'one', title: 'one', trackId: 'A', status: 'Open', createdAt: '2026-10-20', type: 'tokens' }] });
  assert.equal(v2.ok, true);
  if (!v2.ok) return;
  assert.equal(v2.board.version, 5);
  assert.equal(v2.board.tasks[0].type, 'Токены');
});

test('кодек читает версию 3: справочник сохраняется, неизвестные типы авто-создаются', () => {
  const source = board([task('one', 'A', { type: 'Эпик' })],
    [{ name: 'Эпик', color: 'blue', completeOnAdd: true }]);
  const encoded = serializeBoard(source.tracks, source.tasks, source.tags, source.types);
  const decoded = decodeBoardDocument(JSON.parse(encoded));
  assert.equal(decoded.ok, true);
  if (!decoded.ok) return;
  assert.deepEqual(decoded.board.types, [{ name: 'Эпик', color: 'blue', completeOnAdd: true }]);
});

test('дубли справочника типов в файле автонумеруются без потери регистра', () => {
  const decoded = decodeBoardDocument({ version: 3, tracks: [{ id: 'A', name: 'A' }], tasks: [],
    types: [{ name: 'Имя' }, { name: 'имя' }] });
  assert.equal(decoded.ok, true);
  if (!decoded.ok) return;
  assert.deepEqual(decoded.board.types.map((type) => type.name), ['Имя', 'имя 2']);
});

test('экспорт не содержит архивных типов, а архивирование всего включает справочник', () => {
  const before = board([task('one', 'A', { type: 'Эпик' })], [{ name: 'Эпик' }, { name: 'old', archived: true }]);
  assert.deepEqual(exportableBoard(before).types, [{ name: 'Эпик' }]);
  const all = boardCommands.archiveAll()(before);
  assert.deepEqual(all.types.map((type) => type.archived), [true, true]);
  assert.equal(all.tasks[0].archived, true);
});

test('полное удаление архива вычищает типы из задач исключённых треков', () => {
  const before = board([task('one', 'B', { type: 'Эпик' })], [{ name: 'Эпик', archived: true }]);
  before.tracks[1].excludedFromCuts = true;
  const deleted = boardCommands.deleteArchive()(before);
  assert.deepEqual(deleted.types, []);
  assert.equal(deleted.tasks[0].type, undefined);
});
