import test from 'node:test';
import assert from 'node:assert/strict';
import { McpTokenStore, type TokenSnapshot } from '../src/utils/mcpTokenStore';
import { saveSessionUser, clearSessionUser, mcpCacheKey } from '../src/utils/sessionUser';

const name = 'Ася';
const key = mcpCacheKey(name);
const entry = { id: '1', name: 'Календарь' };
const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

function fixture() {
  const data = new Map<string, string>();
  const requests: Array<(tokens: unknown[], status?: number) => void> = [];
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { cookie: '' } });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, value: string) => data.set(k, value),
    removeItem: (k: string) => data.delete(k),
  } });
  Object.defineProperty(globalThis, 'fetch', { configurable: true, value: () =>
    new Promise((resolve) => requests.push((tokens, status = 200) =>
      resolve({ ok: status < 400, status, json: async () => ({ tokens }) }))),
  });
  saveSessionUser(name);
  return { data, requests };
}

test('Запоздалый ответ списка не возвращает отозванный токен', async () => {
  const { data, requests } = fixture();
  data.set(key, JSON.stringify({ tokens: [entry] }));
  const store = new McpTokenStore(name);
  const snapshots: TokenSnapshot[] = [];
  store.prefetch();
  store.watch((view) => snapshots.push(view));
  assert.equal(requests.length, 1);
  const deleting = store.revoke(entry.id);
  assert.deepEqual(snapshots.at(-1)?.tokens, []);
  requests[1]([], 404);
  await deleting;
  requests[0]([entry]);
  await tick();
  assert.deepEqual(snapshots.at(-1)?.tokens, []);
  requests[2]([]);
  await tick();
  assert.equal(snapshots.at(-1)?.revokeError, false);
  assert.deepEqual(JSON.parse(data.get(key)!), { tokens: [] });
});

test('Повреждённый кэш не мешает загрузке, секрет не записывается, выход очищает список', async () => {
  const { data, requests } = fixture();
  data.set(key, '{');
  const store = new McpTokenStore(name);
  const snapshots: TokenSnapshot[] = [];
  store.watch((view) => snapshots.push(view));
  assert.equal(snapshots[0].tokens, null);
  requests[0]([{ ...entry, secret: 'mcp_test_secret' }]);
  await tick();
  assert.equal(snapshots.at(-1)?.tokens?.length, 1);
  assert.equal(data.get(key)?.includes('mcp_test_secret'), false);
  clearSessionUser();
  assert.equal(data.has(key), false);
});

test('Смена аккаунта во время загрузки исключает чужие данные из кэша', async () => {
  const { data, requests } = fixture();
  const store = new McpTokenStore(name);
  store.prefetch();
  saveSessionUser('Влад');
  requests[0]([entry]);
  await tick();
  assert.equal(data.has(key), false);
  assert.equal(data.has(mcpCacheKey('Влад')), false);
});
