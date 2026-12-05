import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeRegistryDocument,
  encodeRegistryDocument,
  LEGACY_BOARD_NAME,
  REGISTRY_VERSION,
} from '../src/utils/registryCodec';

const v4 = (board: object): unknown => ({
  version: 4, tracks: [], tasks: [], tags: [], types: [], assignees: [], ...board,
});

const v5 = (registry: object): unknown => ({
  version: 5, activeBoardId: 'b1', boards: [], ...registry,
});

const track = { id: 'A', name: 'Трек' };
const task = (id: string) => ({
  id, title: id, description: '', status: 'Open', createdAt: '2026-10-20T10:00:00.000Z', trackId: 'A',
});

test('документ v1–v4 мигрирует в реестр с одной доской «Задачи»', () => {
  const result = decodeRegistryDocument(v4({
  selections: [], tracks: [track], tasks: [task('t1')] }));
  assert.ok(result.ok && result.registry);
  assert.equal(result.registry.version, REGISTRY_VERSION);
  assert.equal(result.registry.boards.length, 1);
  const board = result.registry.boards[0];
  assert.equal(board.name, LEGACY_BOARD_NAME);
  assert.equal(board.tracks[0].id, 'A');
  assert.deepEqual(board.selections, []);
  assert.equal(result.registry.activeBoardId, board.id);
});

test('реестр v5: содержимое досок и выборок декодируется как есть', () => {
  const result = decodeRegistryDocument(v5({
    boards: [
      {
        id: 'b1', name: 'Дом', tracks: [track], tasks: [task('t1'), task('t2')], tags: [], types: [], assignees: [],
        selections: [{ id: 's1', name: 'Спринт', color: 'red', icon: 'sprint', taskIds: ['t2', 't1', 't2', 'нет'] }],
      },
      { id: 'b2', name: 'Работа', tracks: [], tasks: [], tags: [], types: [], assignees: [], selections: [] },
    ],
  }));
  assert.ok(result.ok && result.registry);
  assert.equal(result.registry.activeBoardId, 'b1');
  assert.deepEqual(result.registry.boards.map((board) => board.name), ['Дом', 'Работа']);
  // taskIds выборки: только существующие задачи, порядок сохраняется, дубли срезаны.
  assert.deepEqual(result.registry.boards[0].selections[0].taskIds, ['t2', 't1']);
});

test('реестр v5: дубли id и битые сущности дают issues, неизвестная активная доска → первая', () => {
  const duplicated = decodeRegistryDocument(v5({
    boards: [
      { id: 'b1', name: 'Одна', tracks: [], tasks: [], selections: [] },
      { id: 'b1', name: 'Дубль', tracks: [], tasks: [], selections: [] },
    ],
  }));
  assert.equal(duplicated.ok, false);
  assert.ok(duplicated.issues?.some((issue) => issue.code === 'duplicate-id' && issue.path.includes('boards[1]')));

  const selectionIssue = decodeRegistryDocument(v5({
    boards: [{
      id: 'b1', name: 'Дом', tracks: [], tasks: [],
      selections: [{ name: 'Без id', taskIds: [] }],
    }],
  }));
  assert.equal(selectionIssue.ok, false);
  assert.ok(selectionIssue.issues?.some((issue) => issue.code === 'selection'));

  const fallback = decodeRegistryDocument(v5({ activeBoardId: 'нет', boards: [{ id: 'b1', name: 'Одна' }] }));
  assert.ok(fallback.ok && fallback.registry);
  assert.equal(fallback.registry.activeBoardId, 'b1');
});

test('encodeRegistryDocument сохраняет мету досок и выборок, канонизирует активную доску', () => {
  const decoded = decodeRegistryDocument(v5({
    boards: [{
      id: 'b1', name: 'Дом', color: 'green', icon: 'rocket',
      tracks: [track], tasks: [task('t1')], tags: [], types: [], assignees: [],
      selections: [{ id: 's1', name: 'Спринт', icon: 'sprint', taskIds: ['t1'] }],
    }],
  }));
  assert.ok(decoded.ok && decoded.registry);
  const encoded = encodeRegistryDocument({ ...decoded.registry, activeBoardId: 'нет' });
  assert.equal(encoded.version, REGISTRY_VERSION);
  assert.equal(encoded.activeBoardId, 'b1');
  const board = encoded.boards[0];
  assert.equal(board.color, 'green');
  assert.equal(board.icon, 'rocket');
  assert.deepEqual(board.selections, [{ id: 's1', name: 'Спринт', icon: 'sprint', taskIds: ['t1'] }]);
});
