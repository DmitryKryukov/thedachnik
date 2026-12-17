import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { createBrowserFixture } from './helpers/browser.mjs';

const { setup, startStdio } = createBrowserFixture({
  username: 'MCP QA', tracks: [{ id: 'A', name: 'Участок' }],
  tasks: ['first', 'second', 'third'].map((id) => ({
    id, title: id, trackId: 'A', description: '', status: 'Open', createdAt: '2026-01-01T00:00:00Z',
  })), readySelector: '[data-task-id="first"]',
});

async function tokenApi(page, readOnly, id) {
  return page.evaluate(async ({ readOnly, id }) => {
    const { createMcpToken, revokeMcpToken } = await import('/src/utils/mcpTokensApi.ts');
    if (id) return revokeMcpToken(id);
    return createMcpToken('Integration', readOnly);
  }, { readOnly, id });
}

async function connectWriter(page) {
  const { secret } = await tokenApi(page, false);
  return async (name, args) => {
    const reply = await page.request.post(process.env.BACKEND_URL + '/mcp', {
      headers: { Authorization: 'Bearer ' + secret },
      data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
    });
    assert.equal(reply.status(), 200);
    const { result } = await reply.json();
    assert.equal(result.isError, false, result.content[0].text);
    return result.structuredContent;
  };
}

test('Правка MCP между чтением и POST вкладки видна в двух независимых клиентах', { timeout: 45000 }, async (t) => {
  const page = await setup(t);
  const call = await connectWriter(page);
  // В отдельном контексте нет общего BroadcastChannel и localStorage.
  const other = await page.context().browser().newContext({ storageState: await page.context().storageState() });
  t.after(() => other.close());
  const observer = await other.newPage();
  await observer.goto(page.url(), { waitUntil: 'domcontentloaded' });
  await observer.locator('[data-task-id="first"]').waitFor();
  // Первая вкладка может узнать о правке агента только из ответа на свой POST.
  await page.route('**/api/board/ops?*', (route) => route.abort());
  const snapshot = await page.evaluate(async () => (await fetch('/api/board')).json());
  const result = await call('task_update', { board: snapshot.activeBoardId, task: 'first', title: 'Правка агента' });
  assert.equal(result.revision, snapshot.rev + 1);
  await page.locator('[data-task-id="second"]').click();
  await page.locator('.modal-wrapper--open .input--title').fill('Правка пользователя');
  const saved = page.waitForResponse((r) => r.url().endsWith('/api/board/ops') && r.request().method() === 'POST');
  await page.locator('.modal-wrapper--open button[type="submit"]').click();
  const response = await saved;
  assert.equal(response.request().postDataJSON().since, snapshot.rev);
  assert.equal((await response.json()).revision, snapshot.rev + 2);
  for (const client of [page, observer]) {
    await client.locator('[data-task-id="first"] .task__title', { hasText: 'Правка агента' }).waitFor({ timeout: 10000 });
    await client.locator('[data-task-id="second"] .task__title', { hasText: 'Правка пользователя' }).waitFor({ timeout: 10000 });
  }
});

test('MCP и SPA одинаково читают снимок, фрагменты и журнал слияния', async (t) => {
  const page = await setup(t);
  const call = await connectWriter(page);
  const snapshot = () => page.evaluate(async () => (await fetch('/api/board')).json());
  const board = (await snapshot()).activeBoardId;
  await call('board_create', { id: 'fresh' });
  await call('task_create', { board: 'fresh', title: 'Первая' });
  await call('column_create', { board, cut: 'assignee', name: 'Тестовый исполнитель', id: 'review-assignee' });
  await call('task_update', { board, task: 'first', assignees: ['review-assignee'], tags: ['Лето'], type: 'Регрессия MCP' });
  const fragments = [await call('board_export', { board, task: 'first' })];
  for (const [cut, value] of Object.entries({ track: 'A', tag: 'Лето', type: 'Регрессия MCP', assignee: 'review-assignee' })) {
    fragments.push(await call('board_export', { board, cut, value }));
    await call('column_create', { board, cut, name: 'Пустая', id: 'empty-' + cut });
    fragments.push(await call('board_export', { board, cut, value: 'empty-' + cut }));
  }
  const before = await snapshot();
  await call('task_merge', { board, source: 'first', target: 'second' });
  const after = await snapshot();
  const check = await page.evaluate(async ({ before, after, fragments }) => {
    const { decodeRegistryDocument, encodeRegistryDocument } = await import('/src/utils/registryCodec.ts');
    const { decodeBoardDocument } = await import('/src/utils/boardCodec.ts');
    const { buildColumnFragment } = await import('/src/utils/boardFragment.ts');
    const { applyPatch } = await import('/src/utils/syncOps.ts');
    const decoded = decodeRegistryDocument(before);
    if (!decoded.ok) throw new Error(JSON.stringify(decoded.issues));
    const { ops } = await (await fetch('/api/board/ops?since=' + before.rev)).json();
    const replay = ops.reduce((doc, op) => applyPatch(doc, op.patch), decoded.registry);
    const fresh = decodeRegistryDocument(after);
    const task = decodeBoardDocument(fragments[0]);
    const board = decoded.registry.boards.find((b) => b.id === before.activeBoardId);
    const columns = fragments.slice(1).map((fragment) => {
      const cut = fragment.fragment;
      const column = fragment[cut + 's'][0];
      const id = ['type', 'tag'].includes(cut) ? column.name : column.id;
      const ui = buildColumnFragment(board, cut, id);
      const normalize = (value) => {
        const decoded = decodeBoardDocument(JSON.parse(JSON.stringify({ ...value, version: 5 })));
        if (!decoded.ok) throw new Error(JSON.stringify(decoded.issues));
        return decoded.board;
      };
      return [normalize(fragment), normalize(ui)];
    });
    return { replay: encodeRegistryDocument(replay), fresh: encodeRegistryDocument(fresh.registry),
      assignees: task.board.tasks[0].assignees, columns };
  }, { before, after, fragments });
  assert.deepEqual(check.replay, check.fresh);
  assert.deepEqual(check.assignees, ['review-assignee']);
  for (const [actual, expected] of check.columns) {
    assert.ok(actual);
    assert.deepEqual(actual, expected);
  }
  await page.locator('[data-task-id="first"]').waitFor({ state: 'detached' });
  await page.locator('[data-task-id="second"]').waitFor();
  await page.reload();
  await page.locator('[data-task-id="second"]').waitFor();
  assert.equal(await page.locator('[data-task-id="first"]').count(), 0);
});

for (const readOnly of [true, false]) {
  test('Отзыв в открытом stdio, readOnly=' + readOnly, { timeout: 30000 }, async (t) => {
    const page = await setup(t);
    const { secret, token } = await tokenApi(page, readOnly);
    const child = startStdio(secret);
    t.after(() => { if (child.exitCode === null) child.kill(); });
    const lines = createInterface({ input: child.stdout });
    let errors = '';
    child.stderr.on('data', (data) => { errors += data; });
    const responses = [];
    lines.on('line', (line) => responses.push(JSON.parse(line)));
    const ping = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }) + '\n';
    child.stdin.write(ping);
    await once(lines, 'line');
    await tokenApi(page, readOnly, token.id);
    child.stdin.end(ping);
    const [code] = await once(child, 'close');
    assert.equal(code, 1);
    assert.equal(responses.length, 1);
    assert.match(errors, /revoked/);
    assert.ok(!errors.includes(secret));
  });
}

test('Диагностика запуска stdio попадает только в stderr', async () => {
  const child = startStdio('');
  let out = '';
  let err = '';
  child.stdout.on('data', (data) => { out += data; });
  child.stderr.on('data', (data) => { err += data; });
  child.stdin.end();
  const [code] = await once(child, 'close');
  assert.equal(code, 1);
  assert.equal(out, '');
  assert.match(err, /MCP_TOKEN/);
});

test('Два процесса stdio дописывают текст одновременно без потери строк и ревизий', { timeout: 60000 }, async (t) => {
  const page = await setup(t);
  const { secret } = await tokenApi(page, false);
  const snapshot = () => page.evaluate(async () => (await fetch('/api/board')).json());
  const { activeBoardId: board, rev } = await snapshot();
  const submit = async (prefix) => {
    const child = startStdio(secret);
    t.after(() => { if (child.exitCode === null) child.kill(); });
    const lines = createInterface({ input: child.stdout });
    const results = [];
    lines.on('line', (line) => results.push(JSON.parse(line)));
    const closed = once(child, 'close');
    for (let i = 0; i < 5; i++) {
      child.stdin.write(JSON.stringify({
        jsonrpc: '2.0', id: i, method: 'tools/call', params: {
          name: 'task_append_description',
          arguments: { board, task: 'first', text: prefix + i, operation_id: prefix + i },
        },
      }) + '\n');
    }
    child.stdin.end();
    const [code] = await closed;
    assert.equal(code, 0);
    assert.equal(results.length, 5);
    return results.map(({ result, error }) => {
      assert.equal(error, undefined);
      assert.equal(result.isError, false, result.content[0].text);
      return result.structuredContent.revision;
    });
  };
  const revisions = (await Promise.all([submit('left'), submit('right')])).flat().sort((a, b) => a - b);
  assert.deepEqual(revisions, Array.from({ length: 10 }, (_, i) => rev + i + 1));
  const after = await snapshot();
  const task = after.boards.find((item) => item.id === board).tasks.find((item) => item.id === 'first');
  assert.equal(after.rev, rev + 10);
  assert.equal(new Set(task.description.match(/(?:left|right)\d/g)).size, 10);
});
