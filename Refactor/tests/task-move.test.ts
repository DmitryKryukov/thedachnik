import test from 'node:test';
import assert from 'node:assert/strict';
import { applyMove } from '../src/domain/board/taskCommands';
import { isSameTaskOrder } from '../src/domain/board/equality';
import { TaskStatus, type ITask } from '../src/types/task';

function task(id: string, trackId: string, archived = false): ITask {
  return { id, trackId, archived, title: id, description: '', status: TaskStatus.Open, createdAt: new Date('2026-10-22T00:00:00Z') };
}

function ids(tasks: ITask[], trackId: string) {
  return tasks.filter((task) => task.trackId === trackId && !task.archived).map((task) => task.id);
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
