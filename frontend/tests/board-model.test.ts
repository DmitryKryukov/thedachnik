import test from 'node:test';
import assert from 'node:assert/strict';
import { TaskStatus, type ITask } from '../src/types/task';
import type { BoardState } from '../src/domain/board/types';
import { commitBoard, createHistory, undoBoard, redoBoard } from '../src/domain/board/history';
import { taskCommands, cloneTask } from '../src/domain/board/taskCommands';
import { trackCommands, boardCommands, cloneTrack } from '../src/domain/board/trackCommands';
import { activeBoardTasks, exportableBoard } from '../src/screens/TaskManager/model/boardSelectors';
import { tagSectionKey, CUT_NONE_KEY } from '../src/utils/taskCuts';
import { en } from '../src/i18n/en';

function task(id: string, trackId = 'A', fields: Partial<ITask> = {}): ITask {
  return { id, trackId, title: id, description: '', status: TaskStatus.Open, createdAt: new Date('2026-10-20'), ...fields };
}
function board(tasks: ITask[] = []): BoardState {
  return { tracks: [{ id: 'A', name: 'A' }, { id: 'B', name: 'B' }], tasks, tags: [], types: [], assignees: [], selections: [] };
}

test('empty import replaces both collections and one undo restores the entire board', () => {
  const before = board([task('old')]);
  const initial = createHistory(before);
  const imported = commitBoard(initial, boardCommands.replace({
  selections: [], tracks: [{ id: 'A', name: 'Imported' }], tasks: [], tags: [], types: [], assignees: [] }), 'importBoard');
  assert.deepEqual(imported.board.tasks, []);
  assert.equal(imported.past.length, 1);
  const undo = undoBoard(imported)!;
  assert.deepEqual(undo.history.board, before);
  assert.deepEqual(redoBoard(undo.history)!.history.board, imported.board);
});

test('semantic no-op preserves both undo and redo branches', () => {
  const initial = createHistory(board([task('one')]));
  const changed = commitBoard(initial, taskCommands.toggle('one'), 'toggleStatus');
  const undone = undoBoard(changed)!.history;
  const noop = commitBoard(undone, trackCommands.update('A', { name: 'A', completeOnMove: false }), 'renameTrack');
  assert.equal(noop, undone);
  assert.equal(noop.future.length, 1);
  assert.equal(redoBoard(noop)!.history.board.tasks[0].status, TaskStatus.Closed);
});

test('saving an untouched imported task does not turn form normalization into an edit', () => {
  const before = createHistory(board([task('one', 'A', { title: ' one ', description: ' description ' })]));
  const saved = commitBoard(before, taskCommands.update('one', {
    title: 'one', description: 'description', priority: 'normal', assignees: [], tags: [],
  }), 'updateTask');
  assert.equal(saved, before);
  assert.equal(saved.board.tasks[0].title, ' one ');
});

test('move and automatic completion form one atomic history entry', () => {
  const before = board([task('one')]);
  before.tracks[1].completeOnMove = true;
  const changed = commitBoard(createHistory(before), taskCommands.move('one', 'B'), 'moveTask');
  assert.equal(changed.past.length, 1);
  assert.equal(changed.board.tasks[0].trackId, 'B');
  assert.equal(changed.board.tasks[0].status, TaskStatus.Closed);
  assert.equal(undoBoard(changed)!.history.board.tasks[0].status, TaskStatus.Open);
  assert.equal(undoBoard(changed)!.history.board.tasks[0].trackId, 'A');
  assert.equal(before.tasks[0].status, TaskStatus.Open);
});

test('moveColumn relocates every source task and forms one history entry', () => {
  const before = board([task('one', 'A'), task('two', 'A'), task('three', 'B')]);
  const moved = taskCommands.moveColumn('track', { key: 'A', title: 'A' }, { key: 'B', title: 'B' })(before);
  assert.deepEqual(moved.tasks.filter((item) => item.trackId === 'B').map((item) => item.id), ['one', 'two', 'three']);
  const changed = commitBoard(createHistory(before), taskCommands.moveColumn('track', { key: 'A', title: 'A' }, { key: 'B', title: 'B' }), 'moveColumnTasks');
  assert.equal(changed.past.length, 1);
  const undone = undoBoard(changed)!.history;
  assert.deepEqual(undone.board.tasks.map((item) => item.trackId), ['A', 'A', 'B']);
  assert.deepEqual(redoBoard(undone)!.history.board.tasks.filter((item) => item.trackId === 'B').map((item) => item.id), ['one', 'two', 'three']);
});

test('moveColumn between value columns clears the source side of the field', () => {
  const before = board([task('multi', 'A', { assignees: ['Ася', 'Влад'], tags: ['alpha', 'beta'] })]);
  const moved = taskCommands.moveColumn('assignee', { key: 'Ася', title: 'Ася' }, { key: 'Оля', title: 'Оля' })(before);
  assert.deepEqual(moved.tasks[0].assignees, ['Влад', 'Оля']);
});

test('moveColumn from «Без …» adds the value, into «Без …» clears it', () => {
  const alpha = { key: tagSectionKey('alpha'), title: 'alpha' };
  const none = { key: CUT_NONE_KEY, title: 'Без тегов' };
  const before = board([task('empty', 'A'), task('one', 'A', { tags: ['alpha'] })]);
  const intoAlpha = taskCommands.moveColumn('tag', none, alpha)(before);
  assert.deepEqual(intoAlpha.tasks.find((item) => item.id === 'empty')!.tags, ['alpha']);
  const cleared = taskCommands.moveColumn('tag', alpha, none)(before);
  assert.equal(cleared.tasks.find((item) => item.id === 'one')!.tags, undefined);
});

test('moveColumn is a no-op without source tasks or a target column', () => {
  const before = board([task('one', 'A')]);
  assert.equal(taskCommands.moveColumn('track', { key: 'B', title: 'B' }, { key: 'A', title: 'A' })(before), before);
  const alpha = { key: tagSectionKey('alpha'), title: 'alpha' };
  const beta = { key: tagSectionKey('beta'), title: 'beta' };
  assert.equal(taskCommands.moveColumn('tag', alpha, beta)(before), before);
});

test('same-track reorder and no-op do not trigger completion', () => {
  const before = board([task('first'), task('second')]);
  before.tracks[0].completeOnMove = true;
  const history = createHistory(before);
  assert.equal(commitBoard(history, taskCommands.move('first', 'A', 0), 'moveTask'), history);
  const moved = taskCommands.move('first', 'A', { anchorTaskId: 'second', side: 'after' })(before);
  assert.deepEqual(moved.tasks.map((item) => item.id), ['second', 'first']);
  assert.equal(moved.tasks[1].status, TaskStatus.Open);
});

test('anchor drop stays after the visible task despite hidden preceding cards', () => {
  const before = board([task('hidden', 'A', { status: TaskStatus.Closed }), task('visible'), task('moving', 'B')]);
  const moved = taskCommands.move('moving', 'A', { anchorTaskId: 'visible', side: 'after' })(before);
  assert.deepEqual(moved.tasks.filter((item) => item.trackId === 'A' && item.status !== TaskStatus.Closed).map((item) => item.id), ['visible', 'moving']);
});

test('cut move and duplicate use real anchors with filtered cards', () => {
  const alpha = { key: tagSectionKey('alpha'), title: 'alpha' };
  const beta = { key: tagSectionKey('beta'), title: 'beta' };
  const before = board([task('hidden', 'A', { tags: ['alpha'], status: TaskStatus.Closed }),
    task('visible', 'A', { tags: ['alpha'] }), task('moving', 'B', { tags: ['beta'] })]);
  const moved = taskCommands.cutMove('moving', 'tag', beta, alpha, { anchorTaskId: 'visible', side: 'after' })(before);
  assert.deepEqual(moved.tasks.map((item) => item.id), ['hidden', 'visible', 'moving']);
  assert.equal(moved.tasks[2].trackId, 'B');
  const copied = taskCommands.cutDuplicate(cloneTask(before.tasks[2], 'copy'), 'tag', beta, alpha,
    { anchorTaskId: 'visible', side: 'after' })(before);
  assert.deepEqual(copied.tasks.filter((item) => item.tags?.includes('alpha')).map((item) => item.id), ['hidden', 'visible', 'copy']);
  assert.equal(copied.tasks.filter((item) => item.id === 'moving').length, 1);
});

test('focus instance move removes only the source assignee or tag', () => {
  const before = board([task('multi', 'A', { assignees: ['Ася', 'Влад'], tags: ['alpha', 'beta'] })]);
  const moved = taskCommands.cutMove('multi', 'assignee', { key: 'Ася', title: 'Ася' }, { key: 'Оля', title: 'Оля' })(before);
  assert.deepEqual(moved.tasks[0].assignees, ['Влад', 'Оля']);
  const cleared = taskCommands.cutMove('multi', 'tag', { key: tagSectionKey('alpha'), title: 'alpha' }, { key: CUT_NONE_KEY, title: 'Без тегов' })(before);
  assert.deepEqual(cleared.tasks[0].tags, ['beta']);
});

test('track duplication preserves automation and all cloned tasks in one history point', () => {
  const before = board([task('one', 'A', { assignees: ['Ася'], tags: ['alpha'] })]);
  Object.assign(before.tracks[0], { completeOnMove: true, excludedFromCuts: true });
  const copy = cloneTrack(before.tracks[0], 'C');
  const copiedTask = { ...cloneTask(before.tasks[0], 'copy'), trackId: copy.id };
  const changed = commitBoard(createHistory(before), trackCommands.duplicate(copy, [copiedTask], 1), 'duplicateTrack');
  assert.equal(changed.board.tracks[1].completeOnMove, true);
  assert.equal(changed.board.tracks[1].excludedFromCuts, true);
  assert.equal(changed.board.tasks[1].status, TaskStatus.Open);
  assert.notEqual(changed.board.tasks[1].tags, before.tasks[0].tags);
  assert.equal(changed.past.length, 1);
  assert.deepEqual(undoBoard(changed)!.history.board, before);
});

test('archive selector and export omit tasks whose parent track is archived', () => {
  const before = board([task('active'), task('archived-parent', 'B')]);
  const archived = trackCommands.archive('B')(before);
  assert.deepEqual(activeBoardTasks(archived).map((item) => item.id), ['active']);
  assert.deepEqual(exportableBoard(archived).tasks.map((item) => item.id), ['active']);
  assert.equal(archived.tasks.length, 2, 'archive preserves records for undo');
});

test('merge preserves target identity and unions tags and assignees in target-first order', () => {
  const source = task('source', 'A', { assignees: ['Ася'], tags: ['Beta', 'Alpha'], description: 'source text' });
  const target = task('target', 'B', { assignees: ['Оля'], tags: ['Alpha'], status: TaskStatus.Closed, priority: 'major', description: 'target text' });
  const changed = taskCommands.merge(source.id, target.id)(board([source, target]));
  assert.equal(changed.tasks.length, 1);
  assert.deepEqual(changed.tasks[0].assignees, ['Оля', 'Ася']);
  assert.deepEqual(changed.tasks[0].tags, ['Alpha', 'Beta']);
  assert.equal(changed.tasks[0].status, TaskStatus.Closed);
  assert.equal(changed.tasks[0].priority, 'major');
  assert.equal(changed.tasks[0].trackId, 'B');
  assert.equal(changed.tasks[0].description, 'target text\n\n———\n\nsource text');
});

test('merge takes the highest effective priority in either direction, including legacy defaults', () => {
  const priorities = [undefined, 'minor', 'normal', 'major'] as const;
  const rank = { minor: 0, normal: 1, major: 2 };
  for (const sourcePriority of priorities) {
    for (const targetPriority of priorities) {
      const before = board([task('source', 'A', { priority: sourcePriority }), task('target', 'B', { priority: targetPriority })]);
      const merged = taskCommands.merge('source', 'target')(before).tasks[0];
      assert.equal(rank[merged.priority!], Math.max(rank[sourcePriority ?? 'normal'], rank[targetPriority ?? 'normal']));
      assert.equal(before.tasks[0].priority, sourcePriority);
      assert.equal(before.tasks[1].priority, targetPriority);
    }
  }
});

test('merge deduplicates assignees without losing imported names and restores both tasks in one undo', () => {
  const source = task('source', 'A', { assignees: ['Ася', 'Влад', 'Импортированный исполнитель', 'Ася'], priority: 'major' });
  const target = task('target', 'B', { assignees: ['Оля', 'Влад', 'Оля'], priority: 'minor', type: 'docs', status: TaskStatus.Closed });
  const before = board([source, target]);
  const changed = commitBoard(createHistory(before), taskCommands.merge(source.id, target.id), 'mergeTasks');
  const merged = changed.board.tasks[0];
  assert.deepEqual(merged.assignees, ['Оля', 'Влад', 'Ася', 'Импортированный исполнитель']);
  assert.equal(merged.priority, 'major');
  assert.equal(merged.id, target.id);
  assert.equal(merged.type, target.type);
  assert.equal(merged.status, target.status);
  assert.equal(merged.trackId, target.trackId);
  assert.equal(merged.createdAt, target.createdAt);
  assert.equal(changed.past.length, 1);
  const undone = undoBoard(changed)!.history;
  assert.deepEqual(undone.board, before);
  assert.deepEqual(source.assignees, ['Ася', 'Влад', 'Импортированный исполнитель', 'Ася']);
  assert.deepEqual(target.assignees, ['Оля', 'Влад', 'Оля']);
  assert.deepEqual(redoBoard(undone)!.history.board, changed.board);
  for (const sourceAssignees of [undefined, []]) {
    const empty = board([task('source', 'A', { assignees: sourceAssignees }), task('target')]);
    assert.equal(taskCommands.merge('source', 'target')(empty).tasks[0].assignees, undefined);
  }
});

test('history stores operation identity and English redo has its own translation', () => {
  const changed = commitBoard(createHistory(board([task('one')])), taskCommands.toggle('one'), 'toggleStatus');
  const result = redoBoard(undoBoard(changed)!.history)!;
  assert.equal(result.operation, 'toggleStatus');
  assert.match(en[`redo.${result.operation}`], /redone$/);
  assert.notEqual(en[`redo.${result.operation}`], en[`undo.${result.operation}`]);
});

test('task and track copies preserve future fields without sharing nested data', () => {
  const originalTask = { ...task('original'), futureMetadata: { flags: ['custom'], due: new Date('2027-01-01') } };
  const copiedTask = cloneTask(originalTask, 'copy', ' (copy)') as typeof originalTask;
  assert.deepEqual(copiedTask, { ...originalTask, id: 'copy', title: 'original (copy)' });
  assert.notEqual(copiedTask.futureMetadata, originalTask.futureMetadata);
  assert.notEqual(copiedTask.futureMetadata.flags, originalTask.futureMetadata.flags);
  assert.notEqual(copiedTask.createdAt, originalTask.createdAt);
  originalTask.futureMetadata.flags.push('changed');
  assert.deepEqual(copiedTask.futureMetadata.flags, ['custom']);
  const originalTrack = { id: 'A', name: 'A', completeOnMove: true, futureAutomation: { filters: ['custom'] } };
  const copiedTrack = cloneTrack(originalTrack, 'B') as typeof originalTrack;
  assert.deepEqual(copiedTrack.futureAutomation, originalTrack.futureAutomation);
  assert.notEqual(copiedTrack.futureAutomation, originalTrack.futureAutomation);
  assert.notEqual(copiedTrack.futureAutomation.filters, originalTrack.futureAutomation.filters);
});

test('future nested fields participate in history instead of becoming a semantic no-op', () => {
  const original = { ...task('one'), futureData: { value: 'before' } };
  const before = createHistory(board([original]));
  const changed = commitBoard(before, (state) => ({ ...state,
    tasks: [{ ...original, futureData: { value: 'after' } }] }), 'updateTask');
  assert.equal(changed.past.length, 1);
  assert.deepEqual(undoBoard(changed)!.history.board.tasks[0], original);
});

test('пустые выборки переживают выгрузку: членство сужается, состав сохраняется', () => {
  const plain: ITask = {
    id: 't1', title: 'Полить', description: '', status: TaskStatus.Open,
    createdAt: new Date('2026-10-20T00:00:00Z'), trackId: 'A',
  };
  const board: BoardState = {
    tracks: [{ id: 'A', name: 'Огород' }],
    tasks: [plain],
    tags: [], types: [], assignees: [],
    selections: [
      { id: 's1', name: 'Спринт 1', taskIds: ['t1', 'missing'] },
      { id: 's2', name: 'Пустая', taskIds: [] },
    ],
  };
  assert.deepEqual(exportableBoard(board).selections, [
    { id: 's1', name: 'Спринт 1', taskIds: ['t1'] },
    { id: 's2', name: 'Пустая', taskIds: [] },
  ]);
});
