import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from '../src/utils/api';
import {
  createMcpToken,
  fetchMcpTokens,
  revokeMcpToken,
} from '../src/utils/mcpTokensApi';

// API токенов MCP работает поверх общего клиента api.ts (cookie-сессии +
// CSRF). Fetch подменяется скриптованными ответами; document.cookie — пустой.

type FetchCall = { url: string; method: string; body?: unknown };

interface ScriptedResponse { status: number; body?: unknown }

function harness(script: Array<ScriptedResponse | Error> = []) {
  const calls: FetchCall[] = [];
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { cookie: '' } });
  Object.defineProperty(globalThis, 'fetch', { configurable: true, value: async (url: string | URL, init?: RequestInit) => {
    const entry = script.length ? script.shift() : undefined;
    calls.push({ url: String(url), method: init?.method ?? 'GET', body: decodeBody(init?.body as string | undefined) });
    if (entry instanceof Error) throw entry;
    const status = entry?.status ?? 200;
    return { ok: status < 400, status, json: async () => entry?.body };
  } });
  return { calls };
}

function decodeBody(raw?: string): unknown {
  if (raw === undefined) return undefined;
  return JSON.parse(raw);
}

const token = (over: object = {}) => ({
  id: 'tok-1',
  name: 'CI',
  readOnly: true,
  createdAt: '2026-12-17T10:00:00.000000Z',
  lastUsedAt: null,
  ...over,
});

test('fetchMcpTokens reads the token list', async () => {
  const { calls } = harness([
    { status: 200, body: { tokens: [token()] } },
  ]);
  const tokens = await fetchMcpTokens();
  assert.equal(calls[0].method, 'GET');
  assert.equal(calls[0].url.endsWith('/api/mcp-tokens'), true);
  assert.deepEqual(tokens, [{
    id: 'tok-1',
    name: 'CI',
    readOnly: true,
    boardIds: null,
    expiresAt: null,
    allowDestructive: false,
    createdAt: '2026-12-17T10:00:00.000000Z',
    lastUsedAt: null,
  }]);
});

test('createMcpToken posts the name and returns the one-time secret', async () => {
  const { calls } = harness([
    { status: 201, body: { token: token(), secret: 'mcp_secret' } },
  ]);
  const created = await createMcpToken('CI');
  assert.equal(calls[0].url.endsWith('/api/mcp-tokens'), true);
  assert.equal(calls[0].method, 'POST');
  assert.deepEqual(calls[0].body, { name: 'CI', readOnly: true });
  assert.equal(created.secret, 'mcp_secret');
  assert.equal(created.token.id, 'tok-1');
});

test('createMcpToken accepts an omitted name and keeps the expiry and scope returned by the server', async () => {
  const defaults = token({ name: 'Новый токен' });
  const scoped = token({ boardIds: ['board1'], expiresAt: '2027-12-17T10:00:00.000000Z', readOnly: false, allowDestructive: true });
  const { calls } = harness([
    { status: 201, body: { token: defaults, secret: 'mcp_test_1' } },
    { status: 201, body: { token: scoped, secret: 'mcp_test_2' } },
  ]);
  assert.equal((await createMcpToken()).token.name, 'Новый токен');
  assert.deepEqual(calls[0].body, { name: '', readOnly: true });
  const options = { boardIds: ['board1'], expiresInDays: 365, allowDestructive: true };
  const result = await createMcpToken('CI', false, options);
  assert.deepEqual(calls[1].body, { name: 'CI', readOnly: false, ...options });
  assert.deepEqual(result.token, scoped);
});

test('createMcpToken surfaces the name field error code', async () => {
  harness([
    { status: 422, body: { message: 'name_too_long', errors: { name: ['name_too_long'] } } },
  ]);
  await assert.rejects(createMcpToken('x'.repeat(300)), (error: unknown) => {
    assert.equal(error instanceof ApiError, true);
    assert.equal((error as ApiError).status, 422);
    assert.equal((error as ApiError).fieldCode('name'), 'name_too_long');
    return true;
  });
});

test('revokeMcpToken deletes by id and passes 404 through', async () => {
  const okCalls = harness([{ status: 204 }]);
  await revokeMcpToken('tok-1');
  assert.equal(okCalls.calls[0].method, 'DELETE');
  assert.equal(okCalls.calls[0].url.endsWith('/api/mcp-tokens/tok-1'), true);

  harness([{ status: 404, body: { message: 'not_found' } }]);
  await assert.rejects(revokeMcpToken('tok-1'), (error: unknown) => {
    assert.equal(error instanceof ApiError, true);
    assert.equal((error as ApiError).status, 404);
    return true;
  });
});
