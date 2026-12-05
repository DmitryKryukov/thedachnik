import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture } from './helpers/browser.mjs';

const task = (id) => ({ id, title: id, trackId: 'A', description: '', status: 'Open',
  createdAt: '2026-10-24T00:00:00Z', assignees: ['Ася', 'Влад'] });
const { setup: createPage } = createBrowserFixture({
  selections: [],
  tracks: [{ id: 'A', name: 'A' }],
  tasks: [task('one')],
});

async function setup(t, options = {}) {
  const page = await createPage(t, options);
  page.setDefaultTimeout(10000);
  return page;
}

async function openSettings(page) {
  await page.locator('.main-header__icon-btn--avatar').hover();
  await page.locator('.user-menu__item:has-text("Настройки")').click();
  await page.locator('.modal-wrapper--open .settings-modal').waitFor();
}

// Берём первую карточку секции трека.
function avatarBox(page) {
  return page.locator('[data-task-id="one"] .task__assignee').first();
}

function avatarStyle(page, property) {
  return avatarBox(page).locator('.task__assignee-avatar').first().evaluate(
    (node, prop) => getComputedStyle(node)[prop],
    property,
  );
}

for (const theme of ['light', 'dark']) {
  test(`карточка по умолчанию показывает портрет, а с настройкой — мини-индикаторы — ${theme}`, async (t) => {
    const page = await setup(t, { theme });
    const box = avatarBox(page);
    assert.equal(await box.evaluate((node) => node.classList.contains('task__assignee--mini')), false);
    assert.equal(await avatarStyle(page, 'width'), '24px');
    assert.equal(await avatarStyle(page, 'height'), '30px');
    assert.equal(await box.locator('img').count(), 2);
  });

  test(`включение мини-индикаторов превращает портреты в кружочки 12/12 — ${theme}`, async (t) => {
    const page = await setup(t, { theme, settings: { dk_big_assignee_indicators: 'false' } });
    const box = avatarBox(page);
    assert.equal(await box.evaluate((node) => node.classList.contains('task__assignee--mini')), true);
    assert.equal(await avatarStyle(page, 'width'), '12px');
    assert.equal(await avatarStyle(page, 'height'), '12px');
    assert.equal(await avatarStyle(page, 'borderRadius'), '50%');
    assert.equal(await box.locator('img').count(), 0);

    // Перезагрузка сохраняет выбор: настройка живёт в localStorage.
    await page.reload();
    await page.locator('.main-header').waitFor();
    await page.locator('[data-task-id="one"]').waitFor();
    const reloaded = avatarBox(page);
    assert.equal(await reloaded.evaluate((node) => node.classList.contains('task__assignee--mini')), true);
    assert.equal(await reloaded.locator('img').count(), 0);
  });
}

test('переключатель «Большие индикаторы исполнителей» применяется сразу', async (t) => {
  const page = await setup(t);
  await openSettings(page);
  const checkbox = page.locator('#js-checkbox-big-assignees');
  // По умолчанию большие индикаторы включены — чекбокс отмечен.
  assert.equal(await checkbox.isChecked(), true);
  // Выключение больших переключает на мини-индикаторы.
  await checkbox.uncheck();
  // Настройка применяется при переключении; закрытие её не откатывает.
  await page.keyboard.press('Escape');
  await page.locator('.modal-wrapper--open').waitFor({ state: 'detached' });
  const box = avatarBox(page);
  assert.equal(await box.evaluate((node) => node.classList.contains('task__assignee--mini')), true);
  assert.equal(await box.locator('img').count(), 0);

  // Обратное переключение возвращает портреты.
  await openSettings(page);
  await checkbox.check();
  await page.keyboard.press('Escape');
  await page.locator('.modal-wrapper--open').waitFor({ state: 'detached' });
  const reverted = avatarBox(page);
  assert.equal(await reverted.evaluate((node) => node.classList.contains('task__assignee--mini')), false);
  assert.equal(await reverted.locator('img').count(), 2);
});