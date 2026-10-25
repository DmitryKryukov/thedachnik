import test from 'node:test';
import assert from 'node:assert/strict';
import { BOARD_STORAGE_KEY, loadBoard, saveBoard } from '../src/utils/boardRepository';
import type { BoardState } from '../src/domain/board/types';

function storage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  } });
  return values;
}

test('legacy migration reads shared codecs and writes a single authoritative snapshot', () => {
  const values = storage({ dk_tracks: JSON.stringify([{ id: 'A', name: 'A', completeOnMove: true }]),
    tasks: JSON.stringify([{ id: 'one', title: 'one', trackId: 'A', status: 'Open', createdAt: '2026-10-20' }]) });
  const result = loadBoard();
  assert.equal(result.migrated, true);
  assert.equal(result.error, undefined);
  assert.equal(result.board.tracks[0].completeOnMove, true);
  assert.ok(result.board.tasks[0].createdAt instanceof Date);
  assert.equal(saveBoard(result.board).ok, true);
  assert.ok(values.has(BOARD_STORAGE_KEY));
  assert.equal(loadBoard().migrated, false);
});

test('invalid raw data survives subsequent edits until explicit recovery', () => {
  const raw = '{broken';
  const values = storage({ [BOARD_STORAGE_KEY]: raw });
  const result = loadBoard();
  assert.ok(result.error);
  assert.equal(saveBoard({ tasks: [], tracks: [], tags: [], types: [], assignees: [] }).ok, false);
  assert.equal(values.get(BOARD_STORAGE_KEY), raw);
  assert.equal(saveBoard({ tasks: [], tracks: [], tags: [], types: [], assignees: [] }, true).ok, true);
  const loaded = loadBoard().board as BoardState & { version: number };
  assert.equal(loaded.version, 4);
  assert.deepEqual(loaded.tracks, []);
  assert.deepEqual(loaded.tasks, []);
  assert.deepEqual(loaded.tags, []);
});

test('corrupt legacy data is preserved and cannot silently become an empty canonical board', () => {
  const values = storage({ tasks: 'not-json', dk_tracks: '[]' });
  assert.ok(loadBoard().error);
  assert.equal(saveBoard({ tasks: [], tracks: [], tags: [], types: [], assignees: [] }).ok, false);
  assert.equal(values.get('tasks'), 'not-json');
  assert.equal(values.has(BOARD_STORAGE_KEY), false);
});

test('a clean reload after deleting data clears prior write protection', () => {
  storage({ [BOARD_STORAGE_KEY]: 'broken' });
  assert.ok(loadBoard().error);
  storage();
  assert.equal(loadBoard().error, undefined);
  assert.equal(saveBoard({ tasks: [], tracks: [], tags: [], types: [], assignees: [] }).ok, true);
});

test('read and write access failures are surfaced to the controller', () => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('quota'); },
  } });
  assert.ok(loadBoard().error);
  assert.equal(saveBoard({ tasks: [], tracks: [], tags: [], types: [], assignees: [] }, true).ok, false);
});
