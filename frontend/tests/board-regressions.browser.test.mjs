import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture, readStoredBoard, EMPTY_SECTION_KEY, tagSectionKey, assigneeSectionKey, storedAssigneeNames } from './helpers/browser.mjs';

const task = (id, trackId = 'A', fields = {}) => ({ id, title: id, trackId, description: '',
  status: 'Open', createdAt: '2026-10-20T00:00:00Z', ...fields });
const { setup } = createBrowserFixture({
  selections: [], tracks: [{ id: 'A', name: 'A' }, { id: 'B', name: 'B' }],
  tasks: [task('one'), task('two', 'B')], storage: 'legacy' });

async function storedTask(page, id) { return (await readStoredBoard(page)).tasks.find((item) => item.id === id); }
async function importFile(page, board) {
  await page.locator('input.user-menu__file-input').setInputFiles({ name: 'board.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(board)) });
}
async function drag(page, source, target, { focus = false, after, modifiers = [] } = {}) {
  const title = source.locator('.task__title');
  await title.hover();
  const from = await title.boundingBox();
  const box = await target.boundingBox();
  const header = await target.locator('.track__header').boundingBox();
  const afterBox = after ? await after.boundingBox() : undefined;
  const x = from.x + Math.min(60, from.width / 2);
  const y = from.y + from.height / 2;
  const targetY = afterBox ? afterBox.y + afterBox.height + 10 : header.y + header.height + 60;
  await page.mouse.move(x, y); await page.mouse.down();
  await page.mouse.move(x + 12, y);
  for (const key of modifiers) await page.keyboard.down(key);
  await page.mouse.move(box.x + box.width / 2, targetY, { steps: 12 });
  await page.mouse.move(box.x + box.width / 2, targetY + 1);
  await page.locator('.drag-ghost').waitFor();
  await page.mouse.up();
  for (const key of modifiers) await page.keyboard.up(key);
  await page.locator('.drag-ghost').waitFor({ state: 'detached' });
  if (focus) assert.equal(await page.locator('.task-focus-card').count(), 0);
}

test('legacy migration, empty import and undo preserve the entire board', async (t) => {
  const page = await setup(t);
  // Доска засеяна: legacy-ключ ещё не подхвачен или уже в скоупенном кэше.
  assert.equal(await page.evaluate(() => {
    const user = JSON.parse(localStorage.getItem('dk_user') ?? '{}');
    return localStorage.getItem('dk_board') !== null
      || localStorage.getItem(`dk_board:${user.name}`) !== null;
  }), true);
  await importFile(page, { version: 1, tracks: [{ id: 'A', name: 'Imported A' }], tasks: [] });
  await page.locator('.track__name', { hasText: 'Imported A' }).waitFor();
  assert.deepEqual((await readStoredBoard(page)).tasks, []);
  await page.locator('.main-content').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+KeyZ');
  await page.locator('[data-task-id="one"]').waitFor();
  assert.equal((await readStoredBoard(page)).tracks.length, 2);
  assert.equal((await readStoredBoard(page)).tasks.length, 2);
});

test('import preserves automation; malformed import leaves the current board intact', async (t) => {
  const page = await setup(t);
  const document = { version: 1, tracks: [{ id: 'C', name: 'Imported', completeOnMove: true, excludedFromCuts: true }], tasks: [task('imported', 'C')] };
  await importFile(page, document);
  await page.locator('[data-track-id="C"]').waitFor();
  const before = await readStoredBoard(page);
  assert.equal(before.tracks[0].completeOnMove, true);
  assert.equal(before.tracks[0].excludedFromCuts, true);
  await importFile(page, { ...document, tracks: [document.tracks[0], document.tracks[0]] });
  await page.locator('.toast', { hasText: /импорт|Импорт|загрузить/i }).first().waitFor();
  assert.deepEqual(await readStoredBoard(page), before);
});

test('tag none and empty section show different cards with independent counts', async (t) => {
  const page = await setup(t, { tasks: [task('tagged', 'A', { tags: ['None'] }), task('untagged')] });
  await page.locator('.main-header__cut-set label:has-text("Теги")').click();
  assert.deepEqual(await page.locator(`[data-section-id="${tagSectionKey('none')}"] [data-task-id]`).evaluateAll((items) => items.map((item) => item.dataset.taskId)), ['tagged']);
  assert.deepEqual(await page.locator(`[data-section-id="${EMPTY_SECTION_KEY}"] [data-task-id]`).evaluateAll((items) => items.map((item) => item.dataset.taskId)), ['untagged']);
});

test('archiving a track removes its tasks from alternative cuts and undo restores them', async (t) => {
  const page = await setup(t, { tasks: [task('assigned', 'A', { assignees: ['Ася'] })] });
  await page.locator('[data-track-id="A"] .track__name').click({ button: 'right' });
  await page.locator('.track-context-menu button', { hasText: 'Архивировать трек' }).click();
  await page.locator('[data-track-id="A"]').waitFor({ state: 'detached' });
  await page.locator('.main-header__cut-set label:has-text("Исполнители")').click();
  assert.equal(await page.locator('[data-section-id="assignee:asya"] [data-task-id]').count(), 0);
  await page.locator('.main-content').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+KeyZ');
  await page.locator('[data-section-id="assignee:asya"] [data-task-id="assigned"]').waitFor();
});

test('context duplication reads the live checkbox status', async (t) => {
  const page = await setup(t);
  await page.locator('[data-task-id="one"]').click({ button: 'right' });
  await page.locator('.task-focus-card .checkbox').check();
  assert.equal((await storedTask(page, 'one')).status, 'Closed');
  await page.locator('.task-context-menu button', { hasText: 'Дублировать' }).click();
  const copies = (await readStoredBoard(page)).tasks.filter((item) => item.id !== 'one' && item.title.startsWith('one'));
  assert.equal(copies.length, 1);
  assert.equal(copies[0].status, 'Closed');
});

test('saving an unchanged imported task preserves data and does not create an undo step', async (t) => {
  const page = await setup(t, { tasks: [task('one', 'A', { title: ' one ', description: ' description ' })] });
  await page.locator('[data-task-id="one"]').click();
  await page.locator('.modal-wrapper--open textarea').waitFor();
  await page.keyboard.press('Control+Shift+KeyS');
  assert.equal((await storedTask(page, 'one')).title, ' one ');
  await page.keyboard.press('Escape');
  await page.locator('.modal-wrapper--open').waitFor({ state: 'detached' });
  await page.locator('[data-task-id="one"]').hover();
  await page.locator('[data-task-id="one"] .checkbox').check();
  await page.locator('body').click({ position: { x: 4, y: 4 } });
  await page.keyboard.press('Control+KeyZ');
  assert.equal((await storedTask(page, 'one')).status, 'Open');
  assert.equal((await storedTask(page, 'one')).title, ' one ');
});

test('focus drag preserves its source instance and one undo restores both assignees', async (t) => {
  const page = await setup(t, { tasks: [task('multi', 'A', { assignees: ['Ася', 'Влад'] })] });
  await page.locator('.main-header__cut-set label:has-text("Исполнители")').click();
  await page.locator('[data-section-id="assignee:asya"] [data-task-id="multi"]').click({ button: 'right' });
  await drag(page, page.locator('.task-focus-card'), page.locator('[data-section-id="assignee:olya"]'), { focus: true });
  assert.deepEqual(await storedAssigneeNames(page, 'multi'), ['Влад', 'Оля']);
  await page.keyboard.press('Control+KeyZ');
  assert.deepEqual(await storedAssigneeNames(page, 'multi'), ['Ася', 'Влад']);
});

test('entering completion track is atomic and goes to top under hidden completed', async (t) => {
  const page = await setup(t, {
  selections: [], tracks: [{ id: 'A', name: 'A', completeOnMove: true }, { id: 'B', name: 'B' }],
    tasks: [task('hidden', 'A', { status: 'Closed' }), task('visible'), task('moving', 'B')],
    settings: { dk_hide_completed: true } });
  await drag(page, page.locator('[data-task-id="moving"]'), page.locator('[data-track-id="A"]'), { after: page.locator('[data-task-id="visible"]') });
  const data = await readStoredBoard(page);
  assert.equal(data.tasks.find((item) => item.id === 'moving').status, 'Closed');
  assert.ok(data.tasks.findIndex((item) => item.id === 'moving') < data.tasks.findIndex((item) => item.id === 'hidden'), 'при скрытии завершённых перенос в трек с автозавершением ставит задачу в начало');
  await page.keyboard.press('Control+KeyZ');
  assert.equal((await storedTask(page, 'moving')).trackId, 'B');
  assert.equal((await storedTask(page, 'moving')).status, 'Open');
});

test('track duplication retains automation and is undone with its tasks', async (t) => {
  const page = await setup(t, {
  selections: [], tracks: [{ id: 'A', name: 'A', completeOnMove: true, excludedFromCuts: true }], tasks: [task('one')] });
  await page.locator('[data-track-id="A"] .track__name').click({ button: 'right' });
  await page.locator('.track-context-menu button', { hasText: 'Дублировать' }).click();
  const data = await readStoredBoard(page);
  const copy = data.tracks.find((track) => track.id !== 'A');
  assert.equal(copy.completeOnMove, true);
  assert.equal(copy.excludedFromCuts, true);
  assert.equal(data.tasks.filter((item) => item.trackId === copy.id).length, 1);
  await page.keyboard.press('Control+KeyZ');
  assert.equal((await readStoredBoard(page)).tracks.length, 1);
  assert.equal((await readStoredBoard(page)).tasks.length, 1);
});
