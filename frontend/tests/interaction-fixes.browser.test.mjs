import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture, readStoredBoard, tagSectionKey, typeSectionKey, assigneeSectionKey, storedAssigneeNames } from './helpers/browser.mjs';

const task = (id) => ({ id, title: id, trackId: 'A', description: '', status: 'Open',
  createdAt: '2026-10-20T00:00:00Z', assignees: ['Ася', 'Влад'], tags: ['Релиз', 'Дизайн'], type: 'new-component' });
const { setup: createPage } = createBrowserFixture({
  selections: [], tracks: [{ id: 'A', name: 'A' }], tasks: ['one', 'two', 'three'].map(task) });
async function setup(t, options) {
  const page = await createPage(t, options);
  page.setDefaultTimeout(10000);
  return page;
}
const ids = (column) => column.locator('[data-task-id]').evaluateAll((items) => items.map((item) => item.dataset.taskId));

async function startDrag(page, source, target, { before = false } = {}) {
  const title = source.locator('.task__title');
  await title.hover();
  const from = await title.boundingBox();
  const to = await target.boundingBox();
  const x = from.x + Math.min(60, from.width / 2);
  const y = from.y + from.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 12, y);
  await page.mouse.move(to.x + to.width / 2, before ? to.y + 2 : to.y + to.height / 2, { steps: 10 });
  await page.locator('.drag-ghost').waitFor();
}

async function openSettings(page) {
  await page.locator('.main-header__icon-btn--avatar').hover();
  await page.locator('.user-menu__item:has-text("Настройки")').click();
  await page.locator('.modal-wrapper--open .settings-modal').waitFor();
}

test('Command and Shift hints change immediately with a stationary pointer', async (t) => {
  const page = await setup(t);
  await page.locator('.main-header__cut-set label:has-text("Исполнители")').click();
  const column = page.locator('[data-section-id="assignee:asya"]');
  await startDrag(page, column.locator('[data-task-id="one"]'), column.locator('[data-task-id="two"]'));
  const label = page.locator('.drag-ghost__merge-label');
  await page.keyboard.down('Meta');
  await label.filter({ hasText: /Добавить/ }).waitFor();
  await page.keyboard.up('Meta');
  await label.waitFor({ state: 'detached' });
  await page.keyboard.down('Shift');
  await label.filter({ hasText: 'Объединить с' }).waitFor();
  await page.keyboard.up('Shift');
  await label.waitFor({ state: 'detached' });
  await page.keyboard.down('Meta');
  await label.filter({ hasText: /Добавить/ }).waitFor();
  await page.keyboard.down('Shift');
  await label.filter({ hasText: 'Объединить с' }).waitFor();
  await page.keyboard.up('Shift');
  await label.filter({ hasText: /Добавить/ }).waitFor();
  await page.keyboard.up('Meta');
  await label.waitFor({ state: 'detached' });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert.equal((await readStoredBoard(page)).tasks.length, 3);
  assert.equal(await page.locator('.toast').count(), 0);
});

for (const [label, key] of [['Исполнители', assigneeSectionKey('asya')], ['Теги', tagSectionKey('Релиз')], ['Типы', typeSectionKey('Новый компонент')]]) {
  test(`arbitrary reorder within ${label} persists and supports undo/redo`, async (t) => {
    const page = await setup(t);
    await page.locator(`.main-header__cut-set label:has-text("${label}")`).click();
    const column = page.locator(`[data-section-id="${key}"]`);
    const moving = column.locator('[data-task-id="one"]');
    const last = column.locator('[data-task-id="three"]');
    await startDrag(page, moving, last);
    const box = await last.boundingBox();
    await page.mouse.move(box.x + 60, box.y + box.height + 40);
    await page.mouse.up();
    await page.waitForFunction(({ key }) => [...document.querySelectorAll(`[data-section-id="${key}"] [data-task-id]`)].map((el) => el.dataset.taskId).join() === 'two,three,one', { key });
    await page.keyboard.press('Control+KeyZ');
    assert.deepEqual(await ids(column), ['one', 'two', 'three']);
    await page.keyboard.press('Control+Shift+KeyZ');
    assert.deepEqual(await ids(column), ['two', 'three', 'one']);
    await startDrag(page, moving, column.locator('[data-task-id="three"]'), { before: true });
    await page.mouse.up();
    assert.deepEqual(await ids(column), ['two', 'one', 'three']);
    await startDrag(page, moving, column.locator('[data-task-id="two"]'), { before: true });
    await page.mouse.up();
    assert.deepEqual(await ids(column), ['one', 'two', 'three']);
    assert.deepEqual(await storedAssigneeNames(page, 'one'), ['Ася', 'Влад']);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await column.waitFor();
    assert.deepEqual(await ids(column), ['one', 'two', 'three']);
  });
}

test('merge toast and a persistent global notifications switch', async (t) => {
  const page = await setup(t);
  const column = page.locator('[data-track-id="A"]');
  await startDrag(page, column.locator('[data-task-id="one"]'), column.locator('[data-task-id="two"]'));
  await page.keyboard.down('Shift');
  await page.locator('.drag-ghost__merge-label').waitFor();
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await page.locator('.toast', { hasText: '«one» и «two» объединены' }).waitFor();
  assert.equal((await readStoredBoard(page)).tasks.length, 2);
  await openSettings(page);
  await page.locator('#js-checkbox-notifications').uncheck();
  assert.equal(await page.locator('.toast').count(), 0, 'existing toasts disappear');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+KeyZ');
  await column.locator('[data-task-id="one"]').waitFor();
  assert.equal(await page.locator('.toast').count(), 0, 'undo is muted too');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await column.waitFor();
  await column.locator('[data-task-id="one"]').click({ button: 'right' });
  await page.locator('.task-context-menu button', { hasText: 'Копировать' }).click();
  assert.equal(await page.locator('.toast').count(), 0, 'copy is muted after reload');
  await openSettings(page);
  assert.equal(await page.locator('#js-checkbox-notifications').isChecked(), false);
  await page.locator('#js-checkbox-notifications').check();
  await page.keyboard.press('Escape');
  await column.locator('[data-task-id="one"]').click({ button: 'right' });
  await page.locator('.task-context-menu button', { hasText: 'Копировать' }).click();
  await page.locator('.toast', { hasText: '«one» скопирована' }).waitFor();
});

for (const [width, height] of [[1440, 700], [390, 800]]) {
  test(`fixed modal footer and accessible last content at ${width}px`, async (t) => {
    const page = await setup(t, { width, height });
    for (const kind of ['task', 'settings']) {
      if (kind === 'task') {
        await page.locator('[data-track-id="A"]').hover();
        await page.locator('[data-track-id="A"] .track__add-task').click();
      }
      else await openSettings(page);
      const modal = page.locator('.modal-wrapper--open .modal');
      const content = modal.locator('.modal-content');
      const footer = modal.locator('.modal-footer');
      const bottom = async () => footer.evaluate((el) => el.getBoundingClientRect().bottom);
      const initial = await bottom();
      assert.equal(await footer.evaluate((el) => getComputedStyle(el).position), 'fixed');
      await content.evaluate((el) => { el.scrollTop = el.scrollHeight; });
      const header = await modal.locator('.modal-header').boundingBox();
      assert.ok(header.y >= 16, 'scrolling content keeps the header in place');
      assert.ok(Math.abs(await bottom() - initial) < 1, 'scroll does not move the footer');
      assert.ok(Math.abs(await bottom() - height) < 1);
      const tail = await content.evaluate((content) => {
        const el = content.querySelector('.modal-footer').previousElementSibling;
        return { padding: getComputedStyle(el).paddingBottom, bottom: el.getBoundingClientRect().bottom };
      });
      assert.equal(tail.padding, kind === 'settings' ? '78px' : '70px');
      assert.ok(tail.bottom - parseFloat(tail.padding) <= (await footer.boundingBox()).y, 'last content can scroll above the footer');
      await page.screenshot({ path: `/tmp/oc-fixed-footer-${kind}-${width}.png` });
      await page.keyboard.press('Escape');
    }
  });
}

test('same-position drop with hidden completed cards leaves data unchanged', async (t) => {
  const original = [task('one'), { ...task('hidden'), status: 'Closed' }];
  const page = await setup(t, { tasks: original, settings: { dk_hide_completed: true, dk_cut: 'assignee' } });
  const column = page.locator('[data-section-id="assignee:asya"]');
  const card = column.locator('[data-task-id="one"]');
  await startDrag(page, card, card);
  await page.mouse.up();
  assert.deepEqual((await readStoredBoard(page)).tasks.map((item) => item.id), ['one', 'hidden']);
});

test('создание выборки с пустым именем: «Новая выборка», без ошибки валидации', async (t) => {
  const page = await setup(t);
  // Мышь перед кликом — с селекта (hover гасит открытие меню); поп-апу
  // даём осесть.
  await page.mouse.move(0, 0);
  await page.locator('.board-select__segments input[value="selection"]').evaluate((el) => el.parentElement.click());
  await page.locator('.board-select__popover').waitFor();
  await page.waitForTimeout(250);
  await page.getByRole('menuitem', { name: 'Создать выборку' }).click();
  const modal = page.locator('.modal-wrapper--open');
  await modal.waitFor();
  await modal.locator('button[type="submit"]').click();
  await modal.waitFor({ state: 'detached' });
  await page.locator('.modal-wrapper--open .input--error').waitFor({ state: 'detached' });
  const selections = (await readStoredBoard(page)).selections;
  assert.deepEqual(selections.map((item) => item.name), ['Новая выборка']);
  await page.locator('.board-select__segments').getByText('Новая выборка').waitFor();
});
