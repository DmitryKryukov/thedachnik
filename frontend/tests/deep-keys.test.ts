import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBoardEntry,
  decodeRegistryDocument,
  encodeRegistryDocument,
} from '../src/utils/registryCodec';
import { parseTask, isValidTask } from '../src/utils/taskCodec';
import { cloneTask, taskCommands } from '../src/domain/board/taskCommands';
import { commitBoard, createHistory, redoBoard, undoBoard } from '../src/domain/board/history';
import type { BoardState } from '../src/domain/board/types';
import { TaskStatus, type ITask } from '../src/types/task';

// Ключи deep links (code/number/key) — собственность сервера: клиент хранит
// их как есть, сохраняет при всём пути данных и не придумывает для копий.

const baseDocument = {
  id: 't1',
  title: 'Первая',
  description: '',
  status: 'Open',
  createdAt: '2026-11-03T10:00:00.000Z',
  trackId: 'default',
};

test('ключи deep links переживают кодеки реестра и кэш localStorage', () => {
  const task: ITask = {
    id: 't1',
    key: 'DIZ-354',
    title: 'Первая',
    description: '',
    status: TaskStatus.Open,
    createdAt: new Date('2026-11-03T10:00:00.000Z'),
    trackId: 'default',
  };
  const registry = {
    version: 5,
    activeBoardId: 'b1',
    boards: [{
      ...createBoardEntry('b1', 'Дизайн'),
      code: 'DIZ',
      number: 354,
      key: 'DIZ-354',
      tracks: [{ id: 'default', name: 'Дом' }],
      tasks: [task],
    }],
  };

  // Кэш — это JSON строки localStorage: даты превращаются в ISO-строки.
  const document = JSON.parse(JSON.stringify(encodeRegistryDocument(registry)));
  const decoded = decodeRegistryDocument(document);
  assert.equal(decoded.ok, true);

  const board = decoded.registry?.boards[0];
  assert.equal(board?.code, 'DIZ');
  assert.equal(board?.number, 354);
  assert.equal(board?.key, 'DIZ-354');
  assert.equal(board?.tasks[0].key, 'DIZ-354');
});

test('кодек задачи хранит только чистый ключ deep links', () => {
  assert.equal(parseTask({ ...baseDocument, key: 'DIZ-354' }).key, 'DIZ-354');
  assert.equal(parseTask({ ...baseDocument, key: 'мусор' }).key, undefined);
  assert.equal(parseTask({ ...baseDocument, key: '' }).key, undefined);
  assert.equal(parseTask(baseDocument).key, undefined);
  assert.equal(isValidTask({ ...baseDocument, key: 'DIZ-354' }), true);
  assert.equal(isValidTask(baseDocument), true);
});

test('копия задачи не наследует ключ: новый адрес назначает сервер', () => {
  const original: ITask = {
    id: 't1',
    key: 'DIZ-354',
    title: 'Первая',
    description: '',
    status: TaskStatus.Open,
    createdAt: new Date('2026-11-03T10:00:00.000Z'),
    trackId: 'default',
  };

  const duplicate = cloneTask(original, 'fresh-id', ' (копия)');
  assert.equal(duplicate.key, undefined);
  assert.equal(duplicate.title, 'Первая (копия)');
  assert.equal(original.key, 'DIZ-354');

  // Буфер обмена держит ту же задачу (тот же id) — её ключ остаётся при ней.
  const clipboardCopy = cloneTask(original, original.id);
  assert.equal(clipboardCopy.key, 'DIZ-354');
});

test('undo/redo не меняют ключ задачи и не создают лишних шагов (AC-003)', () => {
  const source: BoardState = {
    tracks: [{ id: 'default', name: 'Дом' }],
    tasks: [{
      id: 't1',
      key: 'DIZ-354',
      title: 'Первая',
      description: '',
      status: TaskStatus.Open,
      createdAt: new Date('2026-11-03T10:00:00.000Z'),
      trackId: 'default',
    }],
    tags: [], types: [], assignees: [], selections: [],
  };
  const start = createHistory(source);

  // Правка заголовка — одна undo-точка, ключ живёт вместе с задачей.
  const renamed = commitBoard(start, taskCommands.update('t1', {
    title: 'Новое имя', description: '', tags: [],
  }), 'updateTask');
  assert.equal(renamed.past.length, 1);
  assert.equal(renamed.board.tasks[0].key, 'DIZ-354');

  const undone = undoBoard(renamed);
  assert.ok(undone);
  assert.equal(undone.history.board.tasks[0].title, 'Первая');
  assert.equal(undone.history.board.tasks[0].key, 'DIZ-354');

  const redone = redoBoard(undone.history);
  assert.ok(redone);
  assert.equal(redone.history.board.tasks[0].title, 'Новое имя');
  assert.equal(redone.history.board.tasks[0].key, 'DIZ-354');
});
