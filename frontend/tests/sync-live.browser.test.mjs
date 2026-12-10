import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture } from './helpers/browser.mjs';

// Живая синхронизация двух вкладок одного аккаунта (общие cookie и
// localStorage): правки одной вкладки применяются в соседней без перезагрузки
// — через канал вкладок (BroadcastChannel, почти мгновенно) и поллер
// операций doc.patch (utils/syncTransport). Пользовательский сценарий —
// первый уровень приёмки: телефон/второе устройство проверяются вручную.
function task(id, trackId, title = id) {
  return { id, title, trackId, description: '', status: 'Open', createdAt: '2026-10-22T00:00:00Z' };
}

const { setup } = createBrowserFixture({
  username: 'Sync QA', readySelector: '[data-task-id]',
  tracks: [{ id: 'A', name: 'Огород' }, { id: 'B', name: 'Дом' }],
  tasks: [task('first', 'A', 'Первая'), task('second', 'A', 'Вторая')],
});

async function openSecondTab(page1) {
  const page2 = await page1.context().newPage();
  page2.setDefaultTimeout(10000);
  await page2.goto(new URL(page1.url()).origin, { waitUntil: 'domcontentloaded' });
  await page2.locator('[data-task-id="first"]').waitFor();
  return page2;
}

async function renameTask(page, id, title) {
  await page.locator(`[data-task-id="${id}"]`).click();
  await page.locator('.modal-wrapper--open .task-modal').waitFor();
  await page.locator('.modal-wrapper--open .input--title').fill(title);
  await page.locator('.modal-wrapper--open button[type="submit"]').click();
  await page.locator('.modal-wrapper--open').waitFor({ state: 'detached' });
}

async function order(page, trackId) {
  return page.locator(`[data-track-id="${trackId}"] [data-task-id]`).evaluateAll((els) => els.map((el) => el.dataset.taskId));
}

// Схема переноса — как в task-drag.browser.test.mjs.
async function drag(page, id, trackId) {
  const title = page.locator(`[data-task-id="${id}"] .task__title`);
  await title.hover();
  const source = await title.boundingBox();
  const track = page.locator(`[data-track-id="${trackId}"]`);
  const target = await track.boundingBox();
  const header = await track.locator('.track__header').boundingBox();
  const x = source.x + Math.min(70, source.width / 2);
  const startY = source.y + source.height / 2;
  await page.mouse.move(x, startY);
  await page.mouse.down();
  await page.mouse.move(x + 10, startY);
  const y = header.y + header.height + 60;
  await page.mouse.move(target.x + target.width / 2, y, { steps: 10 });
  await page.mouse.move(target.x + target.width / 2, y + 1);
  await page.locator('.drag-ghost').waitFor();
  await page.mouse.up();
  await page.locator('.drag-ghost').waitFor({ state: 'detached' });
}

test('правка на одной вкладке появляется на соседней без перезагрузки', async (t) => {
  const page1 = await setup(t);
  const page2 = await openSecondTab(page1);

  await renameTask(page1, 'first', 'Изменённая из первой вкладки');
  await page2.locator('.task__title', { hasText: 'Изменённая из первой вкладки' }).waitFor();

  // Канал не односторонний: обратная правка тоже доезжает без перезагрузки.
  await renameTask(page2, 'second', 'Обновлено второй вкладкой');
  await page1.locator('.task__title', { hasText: 'Обновлено второй вкладкой' }).waitFor();
});

test('перенос задачи между колонками доезжает на соседнюю вкладку', async (t) => {
  const page1 = await setup(t);
  const page2 = await openSecondTab(page1);

  await drag(page1, 'first', 'B');
  await page2.locator('[data-track-id="B"] [data-task-id="first"]').waitFor();
  assert.deepEqual(await order(page2, 'A'), ['second'], 'задача уехала из исходной колонки и на второй вкладке');
  assert.deepEqual(await order(page2, 'B'), ['first'], 'задача приехала в целевую колонку на второй вкладке');
});

test('undo на своей вкладке не откатывает чужие правки с соседней', async (t) => {
  const page1 = await setup(t);
  const page2 = await openSecondTab(page1);

  // Сначала своя правка на первой вкладке — её и будет откатывать undo.
  await renameTask(page1, 'first', 'Моя правка');
  await page2.locator('.task__title', { hasText: 'Моя правка' }).waitFor();

  // Пока первая думает — вторая правит ДРУГУЮ задачу.
  await renameTask(page2, 'second', 'Чужая правка');
  await page1.locator('.task__title', { hasText: 'Чужая правка' }).waitFor();

  // Undo на первой: откатывает только 'Моя правка', чужая правка остаётся.
  await page1.keyboard.press('Control+z');
  await page1.waitForFunction(() => document.body.textContent?.includes('Первая'));
  await page1.locator('.task__title', { hasText: 'Чужая правка' }).waitFor();
  assert.equal(await page1.locator('.task__title', { hasText: 'Моя правка' }).count(), 0, 'своя правка откатилась');
});
