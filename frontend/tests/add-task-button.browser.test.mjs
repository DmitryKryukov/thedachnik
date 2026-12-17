import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture, tagSectionKey } from './helpers/browser.mjs';

// Кнопка «Добавить задачу» с разделителем в hover-режиме (настройка «Всегда
// показывать кнопку добавления задач» выключена) скрыты и появляются/
// исчезают мгновенно при наведении на колонку и уходе курсора — без
// анимаций и подъёма снизу. В пустом разрезе (ни одной задачи ни в одной
// колонке) кнопки видны всегда; после создания первой задачи они скрываются
// до наведения. Механика общая для колонок разрезов и выборок (единая
// оболочка колонки).
function task(id, fields = {}) {
  return { id, title: id, trackId: 'A', description: '', status: 'Open', createdAt: '2026-10-22T00:00:00Z', ...fields };
}

// Пустой разрез: сценарий «первая задача» (настройка «Всегда показывать
// кнопку добавления задач» выключена — работает hover-механика).
const emptyBoard = createBrowserFixture({
  username: 'Button QA', readySelector: '.track__add-task',
  settings: { dk_always_show_add_task: 'false' },
  tracks: [{ id: 'A', name: 'Огород' }, { id: 'B', name: 'Дом' }],
  tasks: [],
});

// Непустой разрез: скрытие/мгновенный показ (настройка тоже выключена).
const fullBoard = createBrowserFixture({
  username: 'Button QA 2', readySelector: '[data-task-id]',
  settings: { dk_always_show_add_task: 'false' },
  tracks: [{ id: 'A', name: 'Огород' }, { id: 'B', name: 'Дом' }],
  tasks: [task('t1', { title: 'Полить', tags: ['релиз'] })],
});

// Дефолтная настройка: кнопка видна всегда, без наведения.
const defaultBoard = createBrowserFixture({
  username: 'Button QA 3', readySelector: '[data-task-id]',
  tracks: [{ id: 'A', name: 'Огород' }, { id: 'B', name: 'Дом' }],
  tasks: [task('t1', { title: 'Полить', trackId: 'A' })],
});

const button = (selector) => `${selector} .track__add-task`;
const divider = (selector) => `${selector} .track__footer-divider`;

test('кнопка скрыта по умолчанию и появляется мгновенно при наведении', async (t) => {
  const page = await fullBoard.setup(t);
  assert.equal(await page.locator(button('[data-track-id="A"]')).isVisible(), false, 'без наведения скрыта');
  assert.equal(await page.locator(divider('[data-track-id="A"]')).isVisible(), false, 'разделитель скрыт вместе с кнопкой');
  assert.equal(await page.locator(button('[data-track-id="B"]')).isVisible(), false, 'соседняя колонка тоже');

  // Наведение — мгновенно: без transition, просто видимость.
  await page.locator('[data-track-id="A"]').hover();
  assert.equal(await page.locator(button('[data-track-id="A"]')).isVisible(), true, 'при наведении видна сразу');
  assert.equal(await page.locator(divider('[data-track-id="A"]')).isVisible(), true, 'разделитель виден вместе с кнопкой');
  assert.equal(await page.locator(button('[data-track-id="B"]')).isVisible(), false, 'в соседней колонке скрыта');

  // Эталон: разделитель гаснет под курсором на самой кнопке.
  await page.locator(button('[data-track-id="A"]')).hover();
  assert.equal(await page.locator(divider('[data-track-id="A"]')).evaluate((el) =>
    getComputedStyle(el).opacity === '0'), true, 'под курсором на кнопке разделитель гаснет');

  // Уход — тоже мгновенно: без затуханий и transition.
  await page.mouse.move(4, 4);
  assert.equal(await page.locator(button('[data-track-id="A"]')).isVisible(), false, 'при уходе скрыта сразу');
});

test('пустой разрез держит кнопки на виду, после первой задачи они скрываются', async (t) => {
  const page = await emptyBoard.setup(t);
  assert.equal(await page.locator('[data-board-columns]').getAttribute('data-add-tasks'), 'always',
    'пустой разрез помечен атрибутом');
  for (const id of ['A', 'B']) {
    assert.equal(await page.locator(button(`[data-track-id="${id}"]`)).isVisible(), true,
      `кнопка колонки ${id} видна без наведения`);
  }

  await page.locator('[data-track-id="A"]').hover();
  await page.locator(button('[data-track-id="A"]')).click();
  const modal = page.locator('.modal-wrapper--open').filter({ has: page.locator('.task-modal') });
  await modal.waitFor();
  await modal.locator('.input--title').fill('Первая');
  await modal.locator('button[type="submit"]').click();
  await modal.waitFor({ state: 'detached' });

  // Первая задача на доске: разрез больше не пустой, кнопки скрываются.
  await page.mouse.move(4, 4);
  assert.equal(await page.locator('[data-board-columns]').getAttribute('data-add-tasks'), null,
    'разрез больше не пустой');
  for (const id of ['A', 'B']) {
    assert.equal(await page.locator(button(`[data-track-id="${id}"]`)).isVisible(), false,
      `кнопка колонки ${id} скрыта`);
  }
});

test('механика работает и в колонках-секциях альтернативного разреза', async (t) => {
  const page = await fullBoard.setup(t);
  await page.locator('.main-header__cut-set label:has-text("Теги")').click();
  const section = `[data-section-id="${tagSectionKey('релиз')}"]`;
  await page.locator(section).waitFor();
  assert.equal(await page.locator(button(section)).isVisible(), false, 'кнопка секции скрыта');
  await page.locator(section).hover();
  assert.equal(await page.locator(button(section)).isVisible(), true, 'при наведении видна сразу');
  await page.mouse.move(4, 4);
  assert.equal(await page.locator(button(section)).isVisible(), false, 'при уходе скрыта сразу');
});

test('по умолчанию кнопка видна всегда, без наведения', async (t) => {
  const page = await defaultBoard.setup(t);
  for (const id of ['A', 'B']) {
    assert.equal(await page.locator(button(`[data-track-id="${id}"]`)).isVisible(), true,
      `кнопка колонки ${id} видна без наведения`);
    assert.equal(await page.locator(divider(`[data-track-id="${id}"]`)).isVisible(), true,
      `разделитель колонки ${id} виден`);
  }
  assert.equal(await page.locator('[data-board-columns]').getAttribute('data-add-buttons'), 'always',
    'режим «всегда» отмечен на ленте');
});

for (const theme of ['light', 'dark']) {
  test(`кнопка поверх списка не сдвигает карточки в конце прокрутки (${theme})`, async (t) => {
    const page = await fullBoard.setup(t, {
      theme, height: 600,
      tasks: Array.from({ length: 20 }, (_, i) => task('t' + i)),
    });
    const column = page.locator('[data-track-id="A"]');
    const list = column.locator('.task-scroller');
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(4, 4);
    await list.evaluate((node) => { node.scrollTop = node.scrollHeight; });
    const geometry = () => list.evaluate((node) => ({
      scroll: node.scrollTop,
      bottom: node.getBoundingClientRect().bottom,
      last: node.querySelector('.task:last-child').getBoundingClientRect().bottom,
    }));
    const before = await geometry();
    assert.ok(before.scroll > 0);
    assert.equal(before.bottom, await column.evaluate((node) => node.getBoundingClientRect().bottom));
    await column.hover();
    await column.locator('.track__add-task').waitFor();
    assert.deepEqual(await geometry(), before);
    const dividerTop = await column.locator('.track__footer-divider').evaluate((node) => node.getBoundingClientRect().top);
    assert.ok(before.last <= dividerTop, 'последняя карточка видна целиком');
    await page.mouse.move(4, 4);
    assert.deepEqual(await geometry(), before);
  });
}

test('картинка и подпись пустой колонки не сдвигаются при появлении кнопки', async (t) => {
  const page = await fullBoard.setup(t);
  const column = page.locator('[data-track-id="B"]');
  const positions = () => column.locator('.task--zero > *').evaluateAll((items) =>
    items.map((item) => item.getBoundingClientRect().top));
  await page.evaluate(() => document.fonts.ready);
  await column.hover();
  const visible = await positions();
  assert.equal(visible.length, 2);
  await page.mouse.move(4, 4);
  assert.equal(await column.locator('.track__add-task').isVisible(), false);
  assert.deepEqual(await positions(), visible);
  await column.hover();
  assert.deepEqual(await positions(), visible);
});
