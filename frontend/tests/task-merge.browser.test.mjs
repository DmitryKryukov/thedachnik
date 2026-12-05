import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture, readStoredBoard, tagSectionKey, typeSectionKey, assigneeSectionKey, storedAssigneeNames } from './helpers/browser.mjs';

const source = { id: 'source', title: 'Source', trackId: 'A', description: 'Source text', status: 'Open',
  createdAt: '2026-10-20T00:00:00Z', type: 'Новый компонент', priority: 'major',
  assignees: ['Ася', 'Влад', 'Импортированный исполнитель'], tags: ['source', 'common'] };
const target = { id: 'target', title: 'Target', trackId: 'B', description: 'Target text', status: 'Open',
  createdAt: '2026-10-21T00:00:00Z', type: 'Доработка', priority: 'minor',
  assignees: ['Оля', 'Влад'], tags: ['target', 'common'] };
const { setup } = createBrowserFixture({
  selections: [],
  tracks: [{ id: 'A', name: 'A' }, { id: 'B', name: 'B' }], tasks: [source, target],
});

const cases = [
  ['track', '[data-track-id="A"]', '[data-track-id="B"]'],
  ['assignee', `[data-section-id="${assigneeSectionKey('asya')}"]`, `[data-section-id="${assigneeSectionKey('olya')}"]`],
  ['type', `[data-section-id="${typeSectionKey('Новый компонент')}"]`, `[data-section-id="${typeSectionKey('Доработка')}"]`],
  ['tag', `[data-section-id="${tagSectionKey('source')}"]`, `[data-section-id="${tagSectionKey('target')}"]`],
];

for (const [cut, fromSelector, toSelector] of cases) {
  test(`merge unions assignees and takes highest priority in ${cut}, with undo/redo and reload`, async (t) => {
    const page = await setup(t, { settings: { dk_cut: cut } });
    page.setDefaultTimeout(10000);
    const from = page.locator(`${fromSelector} [data-task-id="source"] .task__title`);
    const to = page.locator(`${toSelector} [data-task-id="target"]`);
    await from.hover();
    const start = await from.boundingBox();
    const finish = await to.boundingBox();
    const x = start.x + Math.min(60, start.width / 2);
    const y = start.y + start.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 12, y);
    await page.locator('.drag-ghost').waitFor();
    await page.keyboard.down('Shift');
    await page.mouse.move(finish.x + finish.width / 2, finish.y + finish.height / 2, { steps: 10 });
    await page.locator('.drag-ghost__merge-label', { hasText: 'Объединить с' }).waitFor();
    await page.mouse.up();
    await page.keyboard.up('Shift');
    await page.locator('.drag-ghost').waitFor({ state: 'detached' });
    await page.locator('.toast', { hasText: 'Задачи «Source» и «Target» объединены' }).waitFor();

    const merged = (await readStoredBoard(page)).tasks;
    assert.equal(merged.length, 1);
    assert.equal(merged[0].id, 'target');
    assert.equal(merged[0].priority, 'major');
    assert.deepEqual(await storedAssigneeNames(page, 'target'), ['Оля', 'Влад', 'Ася', 'Импортированный исполнитель']);
    assert.deepEqual(merged[0].tags, ['target', 'common', 'source']);
    assert.equal(merged[0].type, 'Доработка');
    assert.equal(merged[0].trackId, 'B');
    assert.equal(merged[0].title, 'Target / Source');
    assert.equal(merged[0].description, 'Target text\n\n———\n\nSource text');
    if (cut === 'assignee') {
      const board = await readStoredBoard(page);
      for (const name of await storedAssigneeNames(page, 'target')) {
        const id = board.assignees.find((item) => item.name === name).id;
        assert.equal(await page.locator(`[data-section-id="${assigneeSectionKey(id)}"] [data-task-id="target"]`).count(), 1);
      }
    }
    if (cut === 'tag') {
      for (const tag of merged[0].tags) {
        assert.equal(await page.locator(`[data-section-id="${tagSectionKey(tag)}"] [data-task-id="target"]`).count(), 1);
      }
    }
    await page.keyboard.press('Control+KeyZ');
    const undone = (await readStoredBoard(page)).tasks;
    assert.equal(undone.length, 2, 'one undo restores both original tasks');
    assert.equal(undone.find((task) => task.id === 'source').priority, 'major');
    assert.equal(undone.find((task) => task.id === 'target').priority, 'minor');
    assert.deepEqual(await storedAssigneeNames(page, 'source'), source.assignees);
    assert.deepEqual(await storedAssigneeNames(page, 'target'), target.assignees);
    await page.keyboard.press('Control+Shift+KeyZ');
    assert.deepEqual((await readStoredBoard(page)).tasks, merged);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator(`${toSelector} [data-task-id="target"]`).waitFor();
    assert.deepEqual((await readStoredBoard(page)).tasks, merged);
  });
}
