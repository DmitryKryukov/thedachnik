import test from 'node:test';
import assert from 'node:assert/strict';
import { applyMove, taskCommands, taskFromDraft } from '../src/domain/board/taskCommands';
import { isSameTaskOrder } from '../src/domain/board/equality';
import { commitBoard, createHistory } from '../src/domain/board/history';
import type { BoardState } from '../src/domain/board/types';
import { TaskStatus, type ITask, type TaskDraft } from '../src/types/task';

function task(id: string, trackId: string, archived = false): ITask {
  return { id, trackId, archived, title: id, description: '', status: TaskStatus.Open, createdAt: new Date('2026-10-22T00:00:00Z') };
}

function ids(tasks: ITask[], trackId: string) {
  return tasks.filter((task) => task.trackId === trackId && !task.archived).map((task) => task.id);
}

function board(tasks: ITask[], tracks = [{ id: 'A', name: 'A' }, { id: 'B', name: 'B' }]): BoardState {
  return { tracks, tasks, tags: [], types: [], assignees: [], selections: [] };
}

function draft(fields: Partial<TaskDraft> = {}): TaskDraft {
  return { title: 'moving', description: '', ...fields };
}

test('смена трека при неизменном порядке id является переносом', () => {
  const before = [task('a', 'A'), task('b', 'B'), task('moving', 'B')];
  const after = applyMove(before, 'moving', 'A', 1);
  assert.deepEqual(after.map((task) => task.id), before.map((task) => task.id));
  assert.equal(isSameTaskOrder(before, after), false);
  assert.deepEqual(ids(after, 'A'), ['a', 'moving']);
  assert.equal(before[2].trackId, 'B', 'исходные данные не мутируют');
});

test('перенос туда и обратно в конец применяется каждый раз', () => {
  let tasks = [task('moving', 'A'), task('a', 'A'), task('b', 'B')];
  for (const trackId of ['B', 'A', 'B', 'A']) {
    const next = applyMove(tasks, 'moving', trackId);
    assert.equal(isSameTaskOrder(tasks, next), false);
    tasks = next;
    assert.equal(ids(tasks, trackId).at(-1), 'moving');
  }
});

test('последняя задача массива может перейти в пустой трек', () => {
  const before = [task('a', 'A'), task('moving', 'A')];
  const after = applyMove(before, 'moving', 'empty', 0);
  assert.equal(isSameTaskOrder(before, after), false);
  assert.deepEqual(ids(after, 'empty'), ['moving']);
});

test('бросок на ту же позицию сохраняет массив даже при перемежающихся треках', () => {
  const before = [task('a', 'A'), task('b', 'B'), task('a-last', 'A'), task('b-last', 'B')];
  assert.equal(applyMove(before, 'a-last', 'A', 1), before);
  assert.equal(applyMove(before, 'a', 'A', 0), before);
  assert.equal(applyMove(before, 'a-last', 'A'), before);
});

test('перестановка внутри трека в начало, середину и конец', () => {
  const before = [task('a1', 'A'), task('a2', 'A'), task('b', 'B'), task('a3', 'A')];
  const end = applyMove(before, 'a1', 'A', 2);
  assert.deepEqual(ids(end, 'A'), ['a2', 'a3', 'a1']);
  const middle = applyMove(end, 'a1', 'A', 1);
  assert.deepEqual(ids(middle, 'A'), ['a2', 'a1', 'a3']);
  const start = applyMove(middle, 'a1', 'A', 0);
  assert.deepEqual(ids(start, 'A'), ['a1', 'a2', 'a3']);
  assert.deepEqual(ids(start, 'B'), ['b']);
});

test('архивные задачи не участвуют в расчёте позиции', () => {
  const before = [task('a1', 'A'), task('archived', 'A', true), task('a2', 'A'), task('moving', 'B')];
  assert.equal(applyMove(before, 'a2', 'A', 1), before);
  const after = applyMove(before, 'moving', 'A', 2);
  assert.deepEqual(ids(after, 'A'), ['a1', 'a2', 'moving']);
  assert.deepEqual(after.find((task) => task.id === 'archived'), before[1]);
});

test('индекс за границами списка зажимается к началу или концу', () => {
  const before = [task('a', 'A'), task('b', 'A'), task('moving', 'B')];
  assert.deepEqual(ids(applyMove(before, 'moving', 'A', -10), 'A'), ['moving', 'a', 'b']);
  assert.deepEqual(ids(applyMove(before, 'moving', 'A', 100), 'A'), ['a', 'b', 'moving']);
});

test('неизвестный id не меняет данные', () => {
  const before = [task('a', 'A')];
  assert.equal(applyMove(before, 'missing', 'B'), before);
});

test('сравнение различает порядок и трек, но не несвязанные поля задачи', () => {
  const before = [task('a', 'A'), task('b', 'B')];
  assert.equal(isSameTaskOrder(before, [...before].reverse()), false);
  assert.equal(isSameTaskOrder(before, [before[0]]), false);
  assert.equal(isSameTaskOrder(before, before.map((task) => ({ ...task, title: 'new title' }))), true);
});

test('update переносит задачу в начало целевого трека', () => {
  const state = board([task('a', 'A'), task('b', 'B'), task('moving', 'A')]);
  const after = taskCommands.update('moving', draft({ trackId: 'B' }))(state);
  assert.equal(after.tasks.find((item) => item.id === 'moving')!.trackId, 'B');
  assert.deepEqual(ids(after.tasks, 'B'), ['moving', 'b']);
  assert.equal(after.tasks.find((item) => item.id === 'moving')!.title, 'moving');
});

test('update завершает задачу при переносе в трек с автозавершением', () => {
  const tracks = [{ id: 'A', name: 'A' }, { id: 'B', name: 'B', completeOnMove: true }];
  const state = board([task('a', 'A'), task('moving', 'A')], tracks);
  const after = taskCommands.update('moving', draft({ trackId: 'B' }))(state);
  assert.equal(after.tasks.find((item) => item.id === 'moving')!.status, TaskStatus.Closed);
  assert.deepEqual(ids(after.tasks, 'B'), ['moving']);
});

test('update при переносе оставляет уже закрытую задачу закрытой', () => {
  const tracks = [{ id: 'A', name: 'A' }, { id: 'B', name: 'B', completeOnMove: true }];
  const state = board([{ ...task('moving', 'A'), status: TaskStatus.Closed }], tracks);
  const after = taskCommands.update('moving', draft({ trackId: 'B' }))(state);
  assert.equal(after.tasks[0].status, TaskStatus.Closed);
  assert.equal(after.tasks[0].trackId, 'B');
});

test('update с тем же треком не меняет физический порядок', () => {
  const state = board([task('a', 'A'), task('moving', 'A'), task('b', 'B')]);
  const after = taskCommands.update('moving', draft({ trackId: 'A', title: 'new' }))(state);
  assert.deepEqual(after.tasks.map((item) => item.id), ['a', 'moving', 'b']);
  assert.equal(after.tasks[1].title, 'new');
});

test('update игнорирует неизвестный и архивный трек из черновика', () => {
  const tracks = [{ id: 'A', name: 'A' }, { id: 'B', name: 'B', archived: true }];
  const state = board([task('moving', 'A')], tracks);
  const unknown = taskCommands.update('moving', draft({ trackId: 'X' }))(state);
  assert.equal(unknown.tasks[0].trackId, 'A');
  const archived = taskCommands.update('moving', draft({ trackId: 'B' }))(state);
  assert.equal(archived.tasks[0].trackId, 'A');
});

test('вставка задач в трек кладёт их в начало колонок с сохранением порядка', () => {
  const state = board([task('a', 'A'), task('b', 'B')]);
  const pasted = [task('p1', 'B'), task('p2', 'A'), task('p3', 'B')];
  const after = taskCommands.add(pasted)(state);
  assert.deepEqual(ids(after.tasks, 'B'), ['p1', 'p3', 'b']);
  assert.deepEqual(ids(after.tasks, 'A'), ['p2', 'a']);
});

test('сохранение без изменений не создаёт undo-точку', () => {
  const state = board([task('moving', 'A')]);
  const history = commitBoard(createHistory(state), taskCommands.update('moving', draft({ trackId: 'A' })), 'updateTask');
  assert.equal(history.past.length, 0);
});

test('создание из черновика с треком ставит задачу в начало трека-приёмника', () => {
  const state = board([task('a', 'A'), task('b', 'B')]);
  const fresh = taskFromDraft(draft({ trackId: 'B' }), 'B', 'fresh', new Date('2026-10-24T00:00:00Z'), 'Новая задача');
  assert.equal(fresh.trackId, 'B');
  const after = taskCommands.create(fresh)(state);
  assert.deepEqual(ids(after.tasks, 'B'), ['fresh', 'b']);
});
