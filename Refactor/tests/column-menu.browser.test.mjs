import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture, readStoredBoard, runTaskEdit, EMPTY_SECTION_KEY } from './helpers/browser.mjs';

const { setup } = createBrowserFixture({
  username: 'Menu QA', readySelector: '[data-task-id]',
  tracks: [{ id: 'A', name: 'A' }, { id: 'B', name: 'B' }],
  tasks: ['first', 'second'].map((id) => ({
    id, title: id, trackId: 'A', status: 'Open', description: '', assignees: ['Ася'],
    createdAt: '2026-10-22T00:00:00Z',
  })),
});

async function order(page, trackId) {
  return page.locator(`[data-track-id="${trackId}"] [data-task-id]`).evaluateAll((els) => els.map((el) => el.dataset.taskId));
}

test('вставка задач из меню шапки кладёт их в начало целевой колонки', async (t) => {
  const page = await setup(t);
  await page.locator('[data-track-id="A"] .track-header__menu-btn').click();
  await runTaskEdit(page, 'Копировать');
  await page.locator('[data-track-id="B"] .track-header__menu-btn').click();
  await runTaskEdit(page, 'Вставить');
  assert.deepEqual(await order(page, 'A'), ['first', 'second'], 'оригиналы остаются в источнике');
  assert.equal(await page.locator('[data-track-id="B"] [data-task-id]').count(), 2);
  const stored = await readStoredBoard(page);
  assert.deepEqual(stored.tasks.filter((x) => x.trackId === 'B').map((x) => x.title), ['first', 'second']);
  assert.equal(stored.tasks.findIndex((x) => x.trackId === 'B') < stored.tasks.findIndex((x) => x.trackId === 'A' && x.title === 'first'), true, 'вставленное стоит в начале общего массива');
});

test('«Перенести задачи» не показывает текущую колонку и линии, переносит всё одной undo-точкой', async (t) => {
  const page = await setup(t);
  await page.locator('[data-track-id="A"] .track-header__menu-btn').click();
  await page.locator('.track-menu__item:has-text("Перенести задачи")').hover();
  const flyout = page.locator('.track-move-menu');
  await flyout.waitFor();
  // Текущая колонка A не в списке; единственная цель — B.
  assert.deepEqual(await flyout.locator('.track-menu__item-label').allTextContents(), ['B']);
  await flyout.locator('.track-menu__item:has-text("B")').click();
  assert.equal(await page.locator('[data-track-id="A"] [data-task-id]').count(), 0);
  assert.deepEqual(await order(page, 'B'), ['first', 'second']);
  await page.keyboard.press('Control+z');
  assert.deepEqual(await order(page, 'A'), ['first', 'second']);
  assert.equal(await page.locator('[data-track-id="B"] [data-task-id]').count(), 0);
});

test('«Перенести задачи» отражает линии-сепараторы дивайдером в своей позиции', async (t) => {
  const page = await setup(t, {
    tracks: [
      { id: 'A', name: 'A' },
      { id: 'B', name: 'B' },
      { id: 'SEP', name: '-' },
      { id: 'C', name: 'C' },
    ],
    tasks: [{ id: 'first', title: 'first', trackId: 'A', status: 'Open', createdAt: '2026-10-22T00:00:00Z' }],
  });
  await page.locator('[data-track-id="A"] .track-header__menu-btn').click();
  await page.locator('.track-menu__item:has-text("Перенести задачи")').hover();
  const flyout = page.locator('.track-move-menu');
  await flyout.waitFor();
  // Текущая колонка A исключена; линия-сепаратор «-» не кликабельна,
  // но отражается линейкой-дивайдером строго между B и C.
  assert.deepEqual(await flyout.locator('.track-menu__item-label').allTextContents(), ['B', 'C']);
  assert.equal(await flyout.locator('.track-menu__divider').count(), 1);
  const b = await flyout.locator('.track-menu__item:has-text("B")').boundingBox();
  const d = await flyout.locator('.track-menu__divider').boundingBox();
  const c = await flyout.locator('.track-menu__item:has-text("C")').boundingBox();
  assert.ok(d.y > b.y && d.y < c.y, 'дивайдер лежит между B и C');
});

test('«Перенести задачи» к исполнителю: мини-индикатор 14×14 без фото и тинт цвета', async (t) => {
  const page = await setup(t);
  await page.locator('.main-header__cut-set label:has-text("Исполнители")').click();
  await page.locator('[data-section-id="assignee:vlad"]').locator('.track__name').click({ button: 'right' });
  await page.locator('.track-context-menu .track-menu__item:has-text("Перенести задачи")').hover();
  const flyout = page.locator('.track-move-menu');
  await flyout.waitFor();
  // Цели — все колонки разреза, кроме текущей (Влад): «Без …», Ася, Оля, Дима.
  assert.deepEqual(await flyout.locator('.track-menu__item-label').allTextContents(), [
    'Без исполнителя', 'Ася', 'Оля', 'Дима',
  ]);
  // Мини-индикаторы: кружочки 14×14 у цветных исполнителей (Ася, Оля, Дима),
  // у «Без …» нет; внутри — без фотографий.
  const avatars = flyout.locator('.track-move-menu__avatar');
  assert.equal(await avatars.count(), 3);
  assert.equal(await flyout.locator('.track-move-menu__avatar img').count(), 0, 'без фотографий');
  const box = await avatars.first().boundingBox();
  assert.ok(box.width >= 13 && box.width <= 15 && box.height >= 13 && box.height <= 15, 'кружочек 14×14');
  // Тинт: пункт-цель с цветом колонки несёт --track-color, «Без …» — нет;
  // вычисленный цвет цветной цели отличается от «Без …».
  const asyaItem = flyout.locator('.track-menu__item:has-text("Ася")');
  const noneItem = flyout.locator('.track-menu__item:has-text("Без исполнителя")');
  assert.ok((await asyaItem.getAttribute('style')).includes('--track-color'), 'цветная цель тинтуется');
  assert.equal(await noneItem.getAttribute('style'), null, '«Без …» без тинта');
  assert.notEqual(await asyaItem.evaluate((el) => getComputedStyle(el).color), await noneItem.evaluate((el) => getComputedStyle(el).color));
});

for (const theme of ['light', 'dark']) {
  test(`sort child survives mouseleave, closes with its parent: ${theme}`, async (t) => {
    const page = await setup(t, { theme });
    await page.locator('[data-track-id="A"] .track-header__menu-btn').click();
    await page.locator('.track-menu__item:has-text("Сортировать")').hover();
    const child = page.locator('.track-sort-menu');
    await child.waitFor();
    await page.mouse.move(1400, 950);
    // Longer than the removed 150 ms close timer; this is the regression itself.
    await page.waitForTimeout(300);
    assert.equal(await child.count(), 1);
    assert.equal(await page.locator('.track-menu__popover').count(), 1);
    await page.keyboard.press('Escape');
    await child.waitFor({ state: 'detached' });
    assert.equal(await page.locator('.track-menu__popover').count(), 0);
  });

  test(`context and hover roots are mutually exclusive, including user menu: ${theme}`, async (t) => {
    const page = await setup(t, { theme });
    await page.locator('[data-track-id="A"] .track__name').click({ button: 'right' });
    await page.locator('.track-context-menu').waitFor();
    await page.locator('[data-track-id="B"] .track-header__menu-btn').hover();
    await page.locator('[data-track-id="B"] .track-menu__popover').waitFor();
    assert.equal(await page.locator('.track-context-menu').count(), 0);
    await page.locator('[data-track-id="A"] .track__name').click({ button: 'right' });
    await page.locator('.track-context-menu').waitFor();
    assert.equal(await page.locator('.track-menu__popover').count(), 0);
    await page.locator('.main-header__icon-btn--avatar').hover();
    await page.locator('.user-menu__popover').waitFor();
    assert.equal(await page.locator('.track-context-menu').count(), 0);
  });

  test(`tall menu stays inside viewport; internal scroll keeps it open: ${theme}`, async (t) => {
    const page = await setup(t, { theme, height: 375 });
    await page.locator('[data-track-id="A"] .track__name').click({ button: 'right' });
    const menu = page.locator('.track-context-menu');
    await menu.waitFor();
    const box = await menu.boundingBox();
    assert.ok(box.y >= 7 && box.y + box.height <= 368, 'menu fits between viewport margins');
    const scrollable = await menu.evaluate((element) => element.scrollHeight > element.clientHeight);
    assert.equal(scrollable, true, 'commands keep their size and scroll internally');
    await menu.evaluate((element) => { element.scrollTop = element.scrollHeight; });
    await page.waitForTimeout(50);
    assert.equal(await menu.count(), 1);
    const last = menu.locator('.track-menu__item').last();
    const lastBox = await last.boundingBox();
    assert.ok(lastBox.y >= box.y && lastBox.y + lastBox.height <= box.y + box.height + 1);
    // A scroll of the board is outside the popup family and must dismiss it.
    await page.locator('.tracks-scroller').evaluate((element) => element.dispatchEvent(new Event('scroll')));
    await menu.waitFor({ state: 'detached' });
  });

  test(`sections reuse dismissal and sort flyout like track menus: ${theme}`, async (t) => {
    const page = await setup(t, { theme });
    await page.locator('.main-header__cut-set label:has-text("Исполнители")').click();
    const section = page.locator('[data-section-id]').filter({ has: page.locator('.track__name', { hasText: 'Ася' }) });
    await section.locator('.track__name').click({ button: 'right' });
    const menu = section.locator('.track-context-menu');
    await menu.waitFor();
    // Секция исполнителя — сущность: меню зеркалит трековое целиком.
    assert.deepEqual(await menu.locator('.track-menu__item-label').allTextContents(), [
      'Добавить задачу',
      'Правка задач',
      'Перенести задачи',
      'Снять исполнителя',
      'Редактировать',
      'Дублировать',
      'Сортировать',
      'Архивировать задачи',
      'Архивировать исполнителя',
    ]);
    await menu.locator('button:has-text("Сортировать")').hover();
    await page.locator('.track-sort-menu').waitFor();
    await page.mouse.move(1400, 950);
    await page.waitForTimeout(300);
    assert.equal(await page.locator('.track-sort-menu').count(), 1);
    await page.mouse.click(1400, 950);
    await menu.waitFor({ state: 'detached' });
    assert.equal(await page.locator('.track-sort-menu').count(), 0);
  });
}
