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

test('«Перенести задачи» показывает текущую колонку задизейбленной и переносит всё одной undo-точкой', async (t) => {
  const page = await setup(t);
  await page.locator('[data-track-id="A"] .track-header__menu-btn').click();
  await page.locator('.track-menu__item:has-text("Перенести задачи")').hover();
  const flyout = page.locator('.track-move-menu');
  await flyout.waitFor();
  // Текущая колонка A показана в списке, но задизейблена; цель — B.
  assert.deepEqual(await flyout.locator('.track-menu__item-label').allTextContents(), ['A', 'B']);
  assert.equal(await flyout.locator('.track-menu__item:has-text("A")').isDisabled(), true, 'текущая колонка задизейблена');
  assert.equal(await flyout.locator('.track-menu__item:has-text("B")').isDisabled(), false, 'цель активна');
  await flyout.locator('.track-menu__item:has-text("B")').click();
  assert.equal(await page.locator('[data-track-id="A"] [data-task-id]').count(), 0);
  assert.deepEqual(await order(page, 'B'), ['first', 'second']);
  await page.keyboard.press('Control+z');
  assert.deepEqual(await order(page, 'A'), ['first', 'second']);
  assert.equal(await page.locator('[data-track-id="B"] [data-task-id]').count(), 0);
});

test('«Перенести задачи» отражает линии-сепараторы дивайдером в своей позиции', async (t) => {
  const page = await setup(t, {
    selections: [],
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
  // Текущая колонка A показана задизейбленной; линия-сепаратор «-» не
  // кликабельна, но отражается линейкой-дивайдером строго между B и C.
  assert.deepEqual(await flyout.locator('.track-menu__item-label').allTextContents(), ['A', 'B', 'C']);
  assert.equal(await flyout.locator('.track-menu__item:has-text("A")').isDisabled(), true, 'текущая колонка задизейблена');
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
  // Цели — все колонки разреза, включая текущую (Влад) задизейбленной.
  assert.deepEqual(await flyout.locator('.track-menu__item-label').allTextContents(), [
    'Без исполнителя', 'Ася', 'Влад', 'Оля', 'Дима',
  ]);
  assert.equal(await flyout.locator('.track-menu__item:has-text("Влад")').isDisabled(), true, 'текущая колонка задизейблена');
  const vladItem = flyout.locator('.track-menu__item:has-text("Влад")');
  const vladColor = await vladItem.evaluate((el) => getComputedStyle(el).color);
  const vladBg = await vladItem.locator('.track-move-menu__avatar').evaluate((el) => getComputedStyle(el).backgroundColor);
  assert.equal(vladBg, vladColor, 'индикатор задизейбленного пункта красится цветом его текста');
  assert.equal(await vladItem.getAttribute('style'), null, 'задизейбленный пункт не тинтуется');
  // Мини-индикаторы: кружочки 14×14 у цветных исполнителей (Ася, Влад, Оля, Дима),
  // у «Без …» нет; внутри — без фотографий.
  const avatars = flyout.locator('.track-move-menu__avatar');
  assert.equal(await avatars.count(), 4);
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

test('«Перенести задачи» скрыт у пустой колонки', async (t) => {
  const page = await setup(t);
  await page.locator('[data-track-id="B"] .track-header__menu-btn').click();
  const popover = page.locator('.track-menu__popover');
  await popover.waitFor();
  assert.equal(await popover.locator('.track-menu__item:has-text("Перенести задачи")').count(), 0, 'у пустой колонки пункт скрыт');
});

for (const theme of ['light', 'dark']) {
  test(`каскад сортировки: клин прицеливания держит, увод закрывает мгновенно: ${theme}`, async (t) => {
    const page = await setup(t, { theme });
    await page.locator('[data-track-id="A"] .track-header__menu-btn').click();
    const sortItem = page.locator('.track-menu__item:has-text("Сортировать")');
    await sortItem.hover();
    const child = page.locator('.track-sort-menu');
    await child.waitFor();
    const item = await sortItem.boundingBox();
    const box = await child.boundingBox();
    // Ведём курсор из пункта в подменю через «треугольник прицеливания».
    await page.mouse.move(item.x + item.width - 6, item.y + item.height / 2);
    await page.mouse.move(box.x + 24, box.y + 24, { steps: 8 });
    assert.equal(await child.count(), 1, 'клин прицеливания держит подменю открытым');
    // Возвращаемся на пункт и ведём курсор по диагонали к нижней части
    // подменю: путь соскользывает на соседние пункты, но треугольник
    // (вершина — текущая позиция курсора) держит подменю открытым.
    await sortItem.hover();
    await page.mouse.move(box.x + 30, box.y + box.height - 40, { steps: 12 });
    assert.equal(await child.count(), 1, 'диагональ к подменю не закрывает его');
    // Возвращаемся на пункт и переводим на другой пункт первого уровня.
    await sortItem.hover();
    await page.locator('.track-menu__item:has-text("Архивировать задачи")').hover();
    await page.waitForTimeout(50); // меньше любого таймера — закрытие мгновенное
    assert.equal(await child.count(), 0, 'другой пункт первого уровня закрывает подменю');
    // Снова открываем и уводим курсор строго вниз.
    await sortItem.hover();
    await child.waitFor();
    await page.mouse.move(item.x + item.width / 2, item.y + item.height + 24, { steps: 4 });
    await page.waitForTimeout(50);
    assert.equal(await child.count(), 0, 'уход строго вниз закрывает подменю мгновенно');
    assert.equal(await page.locator('.track-menu__popover').count(), 1, 'родительское меню остаётся открытым');
    await page.keyboard.press('Escape');
    await page.locator('.track-menu__popover').waitFor({ state: 'detached' });
  });

  test(`каскад «Правка задач»: диагональ через соседний пункт не перехватывает подменю: ${theme}`, async (t) => {
    const page = await setup(t, { theme });
    await page.locator('[data-track-id="A"] .track-header__menu-btn').click();
    const editItem = page.locator('.track-menu__item:has-text("Правка задач")');
    await editItem.hover();
    const editMenu = page.locator('.track-edit-menu');
    await editMenu.waitFor();
    const item = await editItem.boundingBox();
    const box = await editMenu.boundingBox();
    // Диагональ из пункта к нижней части подменю проходит по соседнему
    // пункту «Перенести задачи»: пока курсор внутри треугольника
    // прицеливания, соседний пункт не перехватывает подменю.
    await page.mouse.move(item.x + item.width / 2, item.y + item.height / 2);
    await page.mouse.move(box.x + 30, box.y + box.height - 30, { steps: 12 });
    assert.equal(await editMenu.count(), 1, 'диагональ к подменю не закрывает его');
    assert.equal(await page.locator('.track-move-menu').count(), 0, 'соседний пункт не перехватывает подменю');
    // Выход из треугольника строго вниз мгновенно закрывает подменю; если под
    // курсором оказался соседний каскадный пункт, меню переключается на него.
    await editItem.hover();
    await page.mouse.move(item.x + item.width / 2, item.y + item.height + 24, { steps: 4 });
    await page.waitForTimeout(50);
    assert.equal(await editMenu.count(), 0, 'уход строго вниз закрывает подменю мгновенно');
    assert.equal(await page.locator('.track-move-menu').count(), 1, 'меню переключилось на пункт под курсором');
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
      'Экспортировать колонку...',
      'Сортировать',
      'Архивировать задачи',
      'Архивировать исполнителя',
    ]);
    await menu.locator('button:has-text("Сортировать")').hover();
    await page.locator('.track-sort-menu').waitFor();
    await page.mouse.move(1400, 950);
    await page.waitForTimeout(50); // меньше любого таймера — закрытие мгновенное
    assert.equal(await page.locator('.track-sort-menu').count(), 0, 'увод мыши закрывает подменю');
    assert.equal(await menu.count(), 1, 'контекстное меню остаётся открытым');
    await page.mouse.click(1400, 950);
    await menu.waitFor({ state: 'detached' });
    assert.equal(await page.locator('.track-sort-menu').count(), 0);
  });
}
