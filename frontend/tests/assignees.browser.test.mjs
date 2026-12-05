import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture, readStoredBoard } from './helpers/browser.mjs';

const importedTask = {
  id: 'imported', title: 'Импортированная задача', description: '', status: 'Open',
  trackId: 'qa', createdAt: '2026-10-24T00:00:00Z', assignees: ['Пётр'],
};
const { setup } = createBrowserFixture({
  selections: [],
  tracks: [{ id: 'qa', name: 'QA' }], tasks: [importedTask],
});

async function openEditor(page) {
  await page.locator('[data-task-id="imported"]').click();
  const modal = page.locator('.modal-wrapper--open').filter({ has: page.locator('.task-modal') });
  await modal.locator('.assignee-select__trigger').click();
  return modal;
}

async function saveAndRead(page, modal) {
  await modal.locator('button[type="submit"]').click();
  const board = await readStoredBoard(page);
  const task = board.tasks.find(({ id }) => id === 'imported');
  return task.assignees.map((id) => board.assignees?.find((item) => item.id === id)?.name ?? id);
}

for (const theme of ['light', 'dark']) {
  test(`selecting a known assignee retains an imported name and its fallback — ${theme}`, async (t) => {
    const page = await setup(t, { theme });
    const modal = await openEditor(page);
    const unknown = modal.locator('.assignee-select__item').filter({ has: page.getByRole('button', { name: 'Пётр', exact: true }) });
    assert.equal(await unknown.locator('.assignee-select__option-avatar').textContent(), 'П');
    assert.equal(await unknown.locator('img').count(), 0);
    await modal.getByRole('button', { name: 'Ася', exact: true }).click();
    assert.equal(await unknown.getAttribute('aria-selected'), 'true');
    assert.deepEqual(await saveAndRead(page, modal), ['Ася', 'Пётр']);
    await page.reload();
    await page.locator('.main-header').waitFor();
    await page.locator('[data-task-id="imported"]').click();
    assert.equal(await page.locator('.modal-wrapper--open .assignee-select__label').textContent(), 'Ася, Пётр');
  });

  test(`Alt-exclusive intentionally removes the imported assignee — ${theme}`, async (t) => {
    const page = await setup(t, { theme });
    const modal = await openEditor(page);
    await modal.getByRole('button', { name: 'Ася', exact: true }).click({ modifiers: ['Alt'] });
    assert.deepEqual(await saveAndRead(page, modal), ['Ася']);
  });
}

test('native checkbox selection retains imported names', async (t) => {
  const page = await setup(t);
  const modal = await openEditor(page);
  await modal.getByRole('checkbox', { name: 'Влад', exact: true }).click();
  assert.deepEqual(await saveAndRead(page, modal), ['Влад', 'Пётр']);
});

test('a Shift range among known assignees preserves an imported selection outside the range', async (t) => {
  const page = await setup(t);
  const modal = await openEditor(page);
  await modal.getByRole('button', { name: 'Ася', exact: true }).click();
  await modal.getByRole('button', { name: 'Дима', exact: true }).click({ modifiers: ['Shift'] });
  assert.deepEqual(await saveAndRead(page, modal), ['Ася', 'Влад', 'Оля', 'Дима', 'Пётр']);
});
