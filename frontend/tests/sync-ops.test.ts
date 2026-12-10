import test from 'node:test';
import assert from 'node:assert/strict';
import contract from '../../tests/fixtures/board-ops.json';
import {
  applyPatch,
  diffBoardContent,
  diffRegistry,
  patchIsEmpty,
  revertTouched,
  touchesOf,
  type SyncPatch,
} from '../src/utils/syncOps';
import type { RegistryData } from '../src/utils/registryCodec';
import type { BoardState, SelectionData } from '../src/domain/board/types';
import { TaskStatus, type ITask } from '../src/types/task';
import { sameData } from '../src/domain/board/equality';

const task = (id: string, title: string, trackId = 'A', createdAt = new Date('2026-01-01T00:00:00Z')): ITask =>
  ({ id, title, trackId, description: '', status: TaskStatus.Open, createdAt, priority: 'normal', assignees: [], tags: [] });

const content = (tasks: ITask[], selections: SelectionData[] = []): BoardState => ({
  tracks: [{ id: 'A', name: 'Огород' }, { id: 'B', name: 'Дом' }],
  tasks, tags: [], types: [], assignees: [], selections,
});

const registryOf = (state: BoardState): RegistryData => ({
  version: 5,
  activeBoardId: 'board-1',
  boards: [{ id: 'board-1', name: 'Задачи', icon: 'task-list', tracks: state.tracks, tasks: state.tasks, tags: state.tags, types: state.types, assignees: state.assignees, selections: state.selections }],
});

test('diff → apply: перемещение задачи воспроизводится целиком', () => {
  const before = content([task('t1', 'Первая'), task('t2', 'Вторая')]);
  const after = content([task('t2', 'Вторая', 'B'), task('t1', 'Первая')]);
  const patch = diffBoardContent('board-1', before, after);
  assert.ok(!patchIsEmpty(patch), 'операция не пустая');
  const restored = applyPatch(registryOf(before), patch);
  assert.ok(sameData(restored.boards[0].tasks, after.tasks), `после apply задачи как после переноса: ${JSON.stringify(restored.boards[0].tasks)}`);
  // Повторное применение ничего не меняет (идемпотентность).
  assert.ok(sameData(applyPatch(restored, patch).boards[0].tasks, after.tasks), 'apply идемпотентен');
});

test('diff → apply: правка полей и удаление воспроизводятся', () => {
  const before = content([task('t1', 'Первая'), task('t2', 'Вторая')]);
  const after = content([{ ...task('t1', 'Новое имя'), status: TaskStatus.Closed }]);
  const patch = diffBoardContent('board-1', before, after);
  const restored = applyPatch(registryOf(before), patch);
  const tasks = restored.boards[0].tasks as unknown as Array<Record<string, unknown>>;
  assert.equal(tasks.length, 1, 'удалённая задача не воскресает');
  assert.equal(tasks[0].title, 'Новое имя');
  assert.equal(tasks[0].status, 'Closed');
});

test('независимые правки разных задач сливаются в любом порядке', () => {
  const base = registryOf(content([task('t1', 'Первая'), task('t2', 'Вторая')]));
  const left = diffBoardContent('board-1', content([task('t1', 'Первая'), task('t2', 'Вторая')]),
    content([task('t1', 'От левого'), task('t2', 'Вторая')]));
  const right = diffBoardContent('board-1', content([task('t1', 'Первая'), task('t2', 'Вторая')]),
    content([task('t1', 'Первая'), { ...task('t2', 'Вторая'), status: TaskStatus.Closed }]));
  const a = applyPatch(applyPatch(base, left), right);
  const b = applyPatch(applyPatch(base, right), left);
  for (const result of [a, b]) {
    const tasks = result.boards[0].tasks as unknown as Array<Record<string, unknown>>;
    assert.equal(tasks.find((item) => item.id === 't1')?.title, 'От левого');
    assert.equal(tasks.find((item) => item.id === 't2')?.status, 'Closed');
  }
});

test('одно поле одной задачи: побеждает последняя применённая операция', () => {
  const base = registryOf(content([task('t1', 'Первая')]));
  const first = diffBoardContent('board-1', content([task('t1', 'Первая')]), content([task('t1', 'Вариант А')]));
  const second = diffBoardContent('board-1', content([task('t1', 'Первая')]), content([task('t1', 'Вариант Б')]));
  const tasks = applyPatch(applyPatch(base, first), second).boards[0].tasks as unknown as Array<Record<string, unknown>>;
  assert.equal(tasks[0].title, 'Вариант Б');
});

test('выборки: членство и скоуп едут в операции', () => {
  const before = content([task('t1', 'Первая')], [{ id: 's1', name: 'Спринт', taskIds: [] }]);
  const after = content([task('t1', 'Первая')], [{ id: 's1', name: 'Спринт', taskIds: ['t1'] }]);
  const patch = diffBoardContent('board-1', before, after);
  const restored = applyPatch(registryOf(before), patch);
  assert.deepEqual((restored.boards[0].selections[0] as SelectionData).taskIds, ['t1']);
});

test('дифф реестра: создание и удаление доски, мета-правки', () => {
  const before = registryOf(content([task('t1', 'Первая')]));
  const after: RegistryData = {
    ...before,
    boards: [
      { ...before.boards[0], name: 'Переименованная' },
      { id: 'board-2', name: 'Новая', tracks: [], tasks: [], tags: [], types: [], assignees: [], selections: [] },
    ],
  };
  const patch = diffRegistry(before, after);
  const restored = applyPatch(before, patch);
  assert.deepEqual(restored.boards.map((item) => item.id), ['board-1', 'board-2'], 'список досок как в после');
  assert.equal(restored.boards.find((item) => item.id === 'board-1')?.name, 'Переименованная');
  const removed = applyPatch(after, diffRegistry(after, before));
  assert.deepEqual(removed.boards.map((item) => item.id), ['board-1']);
});

test('touchesOf перечисляет задетые сущности и списки', () => {
  const before = content([task('t1', 'Первая')]);
  const after = content([task('t2', 'Вторая', 'B')]);
  const touches = touchesOf(diffBoardContent('board-1', before, after));
  const keys = touches.map((touch) => (touch.entity ? `${touch.entity}:${touch.id}` : `${touch.list}${touch.id ? ':' + touch.id : ''}`));
  assert.ok(keys.includes('task:t1') && keys.includes('task:t2'), `задеты обе задачи: ${keys}`);
  assert.ok(keys.includes('tasks'), `задет и порядок: ${keys}`);
});

test('revertTouched: откат моего переноса не трогает чужие правки', () => {
  const snapshot = content([task('t1', 'Первая'), task('t2', 'Вторая')]);
  // Мой шаг: перенёс t1 в B (меняет только t1 и порядок списка).
  // Пока я думал, чужая правка переименовала t2 (и добавила t3) поверх.
  const foreign = content([{ ...task('t2', 'Чужое имя') }, task('t3', 'Третья'), task('t1', 'Первая', 'B')]);
  const touched = { scope: 'board-1', entity: 'task', id: 't1' } as const;
  const reverted = revertTouched(foreign, snapshot, [touched]);
  const tasks = reverted.tasks as unknown as Array<Record<string, unknown>>;
  assert.equal(tasks.find((item) => item.id === 't1')?.trackId, 'A', 'моя задача вернулась в колонку');
  assert.equal(tasks.find((item) => item.id === 't2')?.title, 'Чужое имя', 'чужая правка не стёрта');
  assert.ok(tasks.some((item) => item.id === 't3'), 'чужая новая задача на месте');
});

test('revertTouched: чужая правка той же сущности молча делает откат невозможным', () => {
  const snapshot = content([task('t1', 'Первая')]);
  const foreign = content([{ ...task('t1', 'Чужое имя') }]);
  const reverted = revertTouched(foreign, snapshot,
    [{ scope: 'board-1', entity: 'task', id: 't1' }], () => true);
  assert.equal((reverted.tasks as unknown as Array<Record<string, unknown>>)[0].title, 'Чужое имя', 'откат пропущен');
});

// Контракт операций общий для фронтенда и бэкенда: кейсы лежат в
// tests/fixtures/board-ops.json и прогоняются на обеих сторонах (как
// транслит): PHP-зеркало applyPatch обязано давать тот же результат.
test('фикстуры контракта board-ops проходят через applyPatch', () => {
  const fixture = contract as unknown as {
    cases: Array<{ name: string; before: RegistryData; patch: SyncPatch; after: RegistryData }>;
  };
  for (const testCase of fixture.cases) {
    const result = JSON.parse(JSON.stringify(applyPatch(testCase.before, testCase.patch))) as RegistryData;
    assert.ok(sameData(result.boards, testCase.after.boards), `кейс «${testCase.name}»`);
  }
});
