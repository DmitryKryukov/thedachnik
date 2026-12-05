import test from 'node:test';
import assert from 'node:assert/strict';
import { TaskStatus, type ITask } from '../src/types/task';
import type { BoardState } from '../src/domain/board/types';
import type { ITrack } from '../src/types/track';
import type { ITag } from '../src/types/tag';
import type { IType } from '../src/types/type';
import type { IAssignee } from '../src/types/assignee';
import { commitBoard, createHistory, undoBoard } from '../src/domain/board/history';
import { trackCommands } from '../src/domain/board/trackCommands';
import { tagCommands, uniqueTagName, ensureTagEntities } from '../src/domain/board/tagCommands';
import { typeCommands, uniqueTypeName } from '../src/domain/board/typeCommands';
import { assigneeCommands } from '../src/domain/board/assigneeCommands';
import { decodeBoardDocument } from '../src/utils/boardCodec';
import { isSeparatorName } from '../src/utils/separatorName';
import { buildCutSections, cutSectionValue, separatorSectionKey, separatorSectionValue,
  canonicalSectionKey, CUT_NONE_KEY } from '../src/utils/taskCuts';

function task(id: string, trackId = 'A', fields: Partial<ITask> = {}): ITask {
  return { id, trackId, title: id, description: '', status: TaskStatus.Open, createdAt: new Date('2026-10-20'), ...fields };
}
function board(tasks: ITask[] = [], fields: Partial<BoardState> = {}): BoardState {
  return { tracks: [{ id: 'A', name: 'A' }, { id: 'B', name: 'B' }], tasks, tags: [], types: [], assignees: [], selections: [], ...fields } as BoardState;
}
// Сырая задача для кодека: кодек принимает строку ISO, а не Date.
function rawTask(id: string, trackId: string, fields: Record<string, unknown> = {}) {
  return { id, trackId, title: id, description: '', status: 'Open', createdAt: '2026-10-20T00:00:00.000Z', ...fields };
}

test('паттерн: одни дефисы — линия, любой вариант черты, пробелы ломают', () => {
  assert.equal(isSeparatorName('-'), true);
  assert.equal(isSeparatorName('--'), true);
  assert.equal(isSeparatorName('---'), true);
  assert.equal(isSeparatorName('–'), true);
  assert.equal(isSeparatorName('—'), true);
  assert.equal(isSeparatorName('-–—'), true);
  assert.equal(isSeparatorName(' --- '), true);
  assert.equal(isSeparatorName('- -'), false);
  assert.equal(isSeparatorName('-x'), false);
  assert.equal(isSeparatorName('x-'), false);
  assert.equal(isSeparatorName(''), false);
  assert.equal(isSeparatorName('  '), false);
});

test('создание трека с дефис-именем даёт линию, задачи в команде не держатся', () => {
  const created = trackCommands.create({ id: 'sep', name: '--' })(board());
  assert.equal(created.tracks[2].separator, true);
  // Обычное имя — обычная колонка.
  const regular = trackCommands.create({ id: 'col', name: 'Колонка' })(board());
  assert.equal('separator' in regular.tracks[2], false);
});

test('смена имени трека применяет правило: пустой трек — линия, задачи (и архивные) блокируют', () => {
  const before = board([task('one', 'A')]);
  // Трек B пуст — дефис-имя даёт линию.
  const line = trackCommands.update('B', { name: '—' })(before);
  assert.equal(line.tracks[1].name, '—');
  assert.equal(line.tracks[1].separator, true);
  // Трек A держит активную задачу — линию не даёт.
  const blocked = trackCommands.update('A', { name: '--' })(before);
  assert.equal('separator' in blocked.tracks[0], false);
  // Архивная задача тоже блокирует.
  const withArchived = board([task('one', 'A'), task('old', 'B', { archived: true })]);
  const archivedBlocked = trackCommands.update('A', { name: '-' })(withArchived);
  assert.equal('separator' in archivedBlocked.tracks[0], false);
  // Правка цвета без смены имени сохраняет флаг.
  const colorOnly = trackCommands.update('B', { color: 'red' })(line);
  assert.equal(colorOnly.tracks[1].separator, true);
});

test('линия, названная обычным именем, снова колонка; с другим дефисом остаётся линией', () => {
  const before = board([], { tracks: [{ id: 'A', name: 'A' }, { id: 'sep', name: '--', separator: true }] });
  const back = trackCommands.update('sep', { name: 'Колонка' })(before);
  assert.equal(back.tracks[1].name, 'Колонка');
  assert.equal('separator' in back.tracks[1], false, 'обычное имя — линия снова колонка');
  // Другой дефис — имя меняется, линия остаётся.
  const otherDash = trackCommands.update('sep', { name: '––' })(before);
  assert.equal(otherDash.tracks[1].name, '––');
  assert.equal(otherDash.tracks[1].separator, true);
  // Линия с другим дефисом держит задачи нетипично — при переходе
  // состояние вычищается: имя дефисное, но задачу линию не отдали.
  const holdingTasks = board([task('one', 'sep')],
    { tracks: [{ id: 'sep', name: '--', separator: true }] });
  const staysLine = trackCommands.update('sep', { name: '––' })(holdingTasks);
  assert.equal(staysLine.tracks[0].name, '––');
  assert.equal('separator' in staysLine.tracks[0], false, 'задачи держатся — колонкой с дефисным именем');
  // Обратная конверсия безусловна: обычное имя делает колонку, даже если
  // линия нетипично держит задачи.
  const becomesColumn = trackCommands.update('sep', { name: 'Колонка' })(holdingTasks);
  assert.equal('separator' in becomesColumn.tracks[0], false);
});

test('удаление сепаратора трека — undoable, undo возвращает доску целиком', () => {
  const before = createHistory(board([], { tracks: [{ id: 'A', name: 'A' }, { id: 'sep', name: '--', separator: true }] }));
  const deleted = commitBoard(before, trackCommands.remove('sep'), 'deleteTrack');
  assert.deepEqual(deleted.board.tracks.map((track) => track.id), ['A']);
  const undone = undoBoard(deleted)!;
  assert.deepEqual(undone.history.board.tracks.map((track) => track.id), ['A', 'sep']);
});

test('теги: дефис-имя без задач — сепаратор, числитель к линиям не применяется', () => {
  const created = tagCommands.create({ name: '--' })(board());
  assert.equal(created.tags[0].name, '--');
  assert.equal(created.tags[0].separator, true);
  assert.equal(created.tags[0].id, undefined, 'id назначается правкой-конверсией, создание имени не портит');
  // Вторая линия с тем же именем — числителя нет.
  const second = tagCommands.create({ name: '--' })(created);
  assert.deepEqual(second.tags.map((tag) => tag.name), ['--', '--']);
});

test('uniqueTagName: линии не блокируют имена, обычные теги числятся', () => {
  const existing: ITag[] = [
    { name: '--', separator: true },
    { name: 'Дизайн' },
  ];
  assert.equal(uniqueTagName(existing, '--'), '--');
  assert.equal(uniqueTagName(existing, 'Дизайн'), 'Дизайн 2');
  // Написание входа сохраняется: сворачивание — только для уникальности.
  assert.equal(uniqueTagName(existing, 'дизайн'), 'дизайн 2');
  assert.equal(uniqueTagName(existing, '--'), '--');
});

test('обычный тег, переименованный в дефис: рядом с линией допустим, рядом с обычным — числитель', () => {
  // Рядом только линия: регулярный '--' + линия '--' допустимы (Q17).
  const nextToLine = board([task('one', 'A', { tags: ['Дизайн'] })],
    { tags: [{ name: 'Дизайн' }, { name: '--', separator: true }] });
  const allowed = tagCommands.update('Дизайн', { name: '--' })(nextToLine);
  assert.equal(allowed.tags[0].name, '--');
  assert.equal('separator' in allowed.tags[0], false);
  assert.equal(allowed.tags[1].separator, true, 'линия не тронута');
  assert.deepEqual(allowed.tasks[0].tags, ['--']);
  // Рядом регулярный '--': две регулярные сущности с одним именем не заводится.
  const nextToRegular = board([task('one', 'A', { tags: ['Дизайн'] })],
    { tags: [{ name: 'Дизайн' }, { name: '--' }] });
  const numbered = tagCommands.update('Дизайн', { name: '--' })(nextToRegular);
  assert.equal(numbered.tags[0].name, '-- 2');
  assert.deepEqual(numbered.tasks[0].tags, ['-- 2']);
});

test('правка линии по id: вторая линия с тем же именем меняется независимо', () => {
  const before = board([], {
    tags: [
      { name: '--', separator: true, id: 's1' },
      { name: '--', separator: true, id: 's2' },
    ] });
  const moved = tagCommands.update('--', { color: 'red' }, 's2')(before);
  assert.deepEqual(moved.tags.map((tag) => tag.color), [undefined, 'red']);
  const renamed = tagCommands.update('--', { name: 'Дизайн' }, 's2')(moved);
  assert.equal(renamed.tags[1].name, 'Дизайн');
  assert.equal('separator' in renamed.tags[1], false, 'обычное имя — линия снова колонка');
  assert.equal('id' in renamed.tags[1], false, 'id у обычной сущности сбрасывается');
  // Первая линия не тронута: имена у линий могут повторяться.
  assert.equal(renamed.tags[0].name, '--');
  assert.equal(renamed.tags[0].separator, true);
  assert.equal(renamed.tags[0].id, 's1');
});

test('перенос линий по id, удаление по id', () => {
  const before = board([], {
    tags: [
      { name: '--', separator: true, id: 's1' },
      { name: '--', separator: true, id: 's2' },
      { name: 'Дизайн' },
    ] });
  const moved = tagCommands.move('--', 0, 's2')(before);
  assert.deepEqual(moved.tags.map((tag) => tag.id), ['s2', 's1', undefined]);
  const removed = tagCommands.remove({ name: '--', separator: true, id: 's1' })(moved);
  assert.deepEqual(removed.tags.map((tag) => tag.id), ['s2', undefined]);
});

test('ensureTagEntities: дефис-имя задачи требует регулярную сущность, линия её не заменяет', () => {
  const before = board([task('one', 'A', { tags: ['--'] })],
    { tags: [{ name: '--', separator: true }] });
  const next = ensureTagEntities(before, ['--']);
  assert.equal(next.tags.length, 2, 'добавлена регулярная сущность');
  assert.equal('separator' in next.tags[1], false);
  assert.equal(next.tags[1].name, '--');
});

test('типы: тот же конверт — линия, числитель вне паттерна, правка по id', () => {
  const created = typeCommands.create({ name: '–' })(board());
  assert.equal(created.types[0].separator, true);
  const second = typeCommands.create({ name: '–' })(created);
  assert.deepEqual(second.types.map((type) => type.name), ['–', '–']);
  assert.equal(uniqueTypeName([{ name: '–', separator: true } as IType], '–'), '–');
  // Правка по id: свежей линии id даёт путь создания (диалоги), здесь —
  // предстроенный.
  const withIds = { ...second, types: second.types.map((type, index) =>
    index ? { ...type, id: `t${index}` } : type) };
  const byId = typeCommands.update('–', { color: 'red' }, 't1')(withIds);
  assert.deepEqual(byId.types.map((type) => type.color), [undefined, 'red']);
  const removed = typeCommands.remove({ name: '–', separator: true, id: 't1' })(byId);
  assert.equal(removed.types.length, 1);
});

test('исполнители: дефис-имя без задач — линия, задачи блокируют, удаление по id', () => {
  const created = assigneeCommands.create({ id: 's1', name: '—' })(board());
  assert.equal(created.assignees![0].separator, true);
  // Пустой исполнитель, переименованный в дефис — линия.
  const line = assigneeCommands.update('s1', { name: '--' })(created);
  assert.equal(line.assignees![0].name, '--');
  assert.equal(line.assignees![0].separator, true);
  // Задачи исполнителя блокируют.
  const holdingTasks = board([task('one', 'A', { assignees: ['s1'] })], { assignees: [{ id: 's1', name: 'Ася' }] });
  const blocked = assigneeCommands.update('s1', { name: '--' })(holdingTasks);
  assert.equal('separator' in blocked.assignees![0], false);
  // Пустой ввод сохраняет прежнее имя.
  const blank = assigneeCommands.update('s1', { name: '   ' })(created);
  assert.equal(blank.assignees![0].name, '—');
  const removed = assigneeCommands.remove('s1')(created);
  assert.deepEqual(removed.assignees, []);
});

test('секции: линия в разрезе тега/типа/исполнителя ключом sep:<id>, значения у ключа нет', () => {
  const tracks: ITrack[] = [{ id: 'A', name: 'A' }, { id: 'sep', name: '--', separator: true }];
  const trackSections = buildCutSections('track', tracks, (key) => key);
  assert.deepEqual(trackSections, [
    { key: 'A', title: 'A' },
    { key: 'sep', title: '--', separator: true },
  ]);
  // Порядок секций — порядок справочника: обычный '--' и линия '--' —
  // разные ключи.
  const tags: ITag[] = [{ name: '--' }, { name: '--', separator: true, id: 's1' }, { name: 'Дизайн' }];
  const tagSections = buildCutSections('tag', tracks, (key) => key, tags);
  assert.equal(tagSections[0].key, CUT_NONE_KEY);
  assert.deepEqual(tagSections[1], { key: 'tag:--', title: '--' });
  assert.deepEqual(tagSections[2], { key: separatorSectionKey('s1'), title: '--', separator: true });
  assert.deepEqual(tagSections[3], { key: 'tag:%D0%B4%D0%B8%D0%B7%D0%B0%D0%B9%D0%BD', title: 'Дизайн' });
  // У ключа линии нет значения: дроп задач на линию — no-op.
  assert.equal(cutSectionValue('tag', separatorSectionKey('s1')), null);
  assert.equal(cutSectionValue('type', separatorSectionKey('s1')), null);
  assert.equal(cutSectionValue('assignee', separatorSectionKey('s1')), null);
  // Ключ каноничен сам по себе: секция-линия не сворачивается в поле.
  assert.equal(canonicalSectionKey('tag', separatorSectionKey('s1')), separatorSectionKey('s1'));
  // Регулярный тег с именем линии и линия — разные ключи.
  assert.notEqual(canonicalSectionKey('tag', 'tag:--'), separatorSectionKey('s1'));
  const types: IType[] = [{ name: '–', separator: true, id: 't1' }];
  const typeSections = buildCutSections('type', tracks, (key) => key, [], types);
  assert.deepEqual(typeSections[1], { key: separatorSectionKey('t1'), title: '–', separator: true });
  const assignees: IAssignee[] = [{ id: 's2', name: '—', separator: true }];
  const assigneeSections = buildCutSections('assignee', tracks, (key) => key, [], [], assignees);
  assert.deepEqual(assigneeSections[1], { key: separatorSectionKey('s2'), title: '—', separator: true });
  assert.equal(separatorSectionValue(separatorSectionKey('t1')), 't1');
});

test('кодек: дефис-имя без задач и без флага превращается в линию, флаг в файле каноничен', () => {
  // Трек -- без задач — линия; тег -- у задачи требует регулярную сущность.
  const derived = decodeBoardDocument({
    version: 4,
    tracks: [{ id: 'A', name: 'A' }, { id: 'sep', name: '--' }],
    tasks: [rawTask('one', 'A', { tags: ['--'] })],
    tags: [{ name: '--' }],
    types: [{ name: '–' }],
    assignees: [{ id: 's1', name: '—' }],
  });
  assert.equal(derived.ok, true);
  if (!derived.ok) return;
  assert.equal(derived.board.tracks[1].separator, true, 'трек-дефис без задач — линия');
  assert.equal('separator' in derived.board.tags[0], false, 'дефис-тег держит задачу — регулярная сущность');
  assert.equal(derived.board.types[0].separator, true);
  assert.equal(derived.board.assignees![0].separator, true);
  // Явный флаг каноничен: колонка с именем-дефисом остаётся колонкой.
  const canonical = decodeBoardDocument({
    version: 4,
    tracks: [{ id: 'sep', name: '--', separator: false }],
    tasks: [],
    tags: [],
    types: [],
    assignees: [],
  });
  assert.equal(canonical.ok, true);
  if (!canonical.ok) return;
  assert.equal('separator' in canonical.board.tracks[0], false, 'флаг false — колонка, флаг в снимок не пишется');
  // Линии по флагу файла: задачи у линий допустимы, дубли автонумерацией не портятся.
  const flagged = decodeBoardDocument({
    version: 4,
    tracks: [{ id: 'A', name: 'A' }, { id: 'sep', name: '--', separator: true }],
    tasks: [rawTask('one', 'A')],
    tags: [{ name: '--', separator: true, id: 's1' }, { name: '--', separator: true, id: 's2' }],
    types: [],
    assignees: [],
  });
  assert.equal(flagged.ok, true);
  if (!flagged.ok) return;
  assert.equal(flagged.board.tracks[1].separator, true, 'флаг каноничен — линия остаётся линией');
  assert.deepEqual(flagged.board.tags.map((tag) => tag.id), ['s1', 's2'], 'дубли линий автонумерацией не портятся');
});

test('дубли справочника в файле: имена-дефисы не портятся, обычные числятся', () => {
  const decoded = decodeBoardDocument({
    version: 4,
    tracks: [],
    tasks: [],
    tags: [{ name: 'Дизайн' }, { name: 'дизайн' }, { name: '--' }, { name: '--' }],
    types: [],
    assignees: [],
  });
  assert.equal(decoded.ok, true);
  if (!decoded.ok) return;
  assert.deepEqual(decoded.board.tags.map((tag) => tag.name), ['Дизайн', 'дизайн 2', '--', '--']);
  assert.equal(decoded.board.tags[3].id, undefined, 'файл без флага — дубли дефисов остаются регулярными без числа');
});
