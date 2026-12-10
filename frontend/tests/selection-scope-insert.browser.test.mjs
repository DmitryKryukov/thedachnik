import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture, readStoredBoard } from './helpers/browser.mjs';

// Режим «Задачи» в выборке: новая задача (создание в модалке, дубль, вставка
// из буфера) сразу входит в скоуп выборки — одной undo-точкой вместе с самой
// операцией. В «Плане» состав правится явно: создание членство не даёт.
function task(id, fields = {}) {
  return { id, title: id, trackId: 'A', description: '', status: 'Open', createdAt: '2026-10-22T00:00:00Z', ...fields };
}

const { setup } = createBrowserFixture({
  username: 'Scope QA', readySelector: '[data-task-id]',
  tracks: [{ id: 'A', name: 'Огород' }, { id: 'B', name: 'Дом' }],
  tasks: [task('t2', { title: 'Посторонняя', trackId: 'B' })],
});

async function openSelectionMenu(page) {
  // Меню выборок гасится hover-состоянием селекта — мышь убираем заранее.
  await page.mouse.move(0, 0);
  await page.locator('.board-select__segments input[value="selection"]').evaluate((el) => el.parentElement.click());
  await page.locator('.board-select__popover').waitFor();
  await page.waitForTimeout(250);
}

async function createSelection(page, name) {
  await openSelectionMenu(page);
  await page.getByRole('menuitem', { name: 'Создать выборку' }).click();
  const modal = page.locator('.modal-wrapper--open');
  await modal.waitFor();
  await modal.locator('input[placeholder="Название выборки"]').fill(name);
  await page.getByRole('button', { name: 'Создать выборку' }).click();
  await page.locator('.toast', { hasText: 'Выборка создана' }).last().waitFor();
}

async function openTab(page, label) {
  await page.locator(`.main-header__selection-tabs label:has-text("${label}")`).click();
  await page.waitForTimeout(150);
}

async function addTask(page, title) {
  await page.locator('[data-track-id="A"]').hover();
  await page.locator('[data-track-id="A"] .track__add-task').click();
  const modal = page.locator('.modal-wrapper--open').filter({ has: page.locator('.task-modal') });
  await modal.waitFor();
  await modal.locator('.input--title').fill(title);
  await modal.locator('button[type="submit"]').click();
  await modal.waitFor({ state: 'detached' });
}

async function scopeTaskIds(page, name) {
  const board = await readStoredBoard(page);
  return board.selections.find((item) => item.name === name).taskIds;
}

test('создание задачи в «Задачах» выборки кладёт её в скоуп', async (t) => {
  const page = await setup(t);
  await createSelection(page, 'Скоуп');
  await openTab(page, 'Задачи');
  // Пустое окно выборки: посторонние задачи доски в нём не видны.
  assert.equal(await page.locator('[data-board-columns] [data-task-id]').count(), 0, 'окно выборки пустое');

  await addTask(page, 'Первая');
  // Задача видна сразу: членство в скоупе выдано моментом создания.
  await page.locator('[data-board-columns] [data-task-id]', { hasText: 'Первая' }).waitFor();
  const ids = await scopeTaskIds(page, 'Скоуп');
  assert.equal(ids.length, 1, 'задача в скоупе выборки');
});

test('дубль задачи в «Задачах» выборки тоже попадает в скоуп', async (t) => {
  const page = await setup(t);
  await createSelection(page, 'Скоуп');
  await openTab(page, 'Задачи');
  await addTask(page, 'Первая');

  await page.locator('[data-board-columns] [data-task-id]').first().click({ button: 'right' });
  await page.locator('.task-context-menu button', { hasText: 'Дублировать' }).click();
  await page.locator('[data-board-columns] [data-task-id]').first().waitFor();
  await page.waitForTimeout(300);
  assert.equal(await page.locator('[data-board-columns] [data-task-id]').count(), 2, 'копия показана в окне выборки');
  assert.equal((await scopeTaskIds(page, 'Скоуп')).length, 2, 'копия в скоупе выборки');
});

test('копирование-вставка в «Задачах» выборки попадает в скоуп', async (t) => {
  const page = await setup(t);
  await createSelection(page, 'Скоуп');
  await openTab(page, 'Задачи');
  await addTask(page, 'Первая');

  await page.locator('[data-board-columns] [data-task-id]').first().click({ button: 'right' });
  await page.locator('.task-context-menu button', { hasText: 'Копировать' }).click();
  await page.locator('[data-board-columns] [data-task-id]').first().click({ button: 'right' });
  await page.locator('.task-context-menu button', { hasText: 'Вставить' }).click();
  await page.waitForTimeout(300);
  assert.equal(await page.locator('[data-board-columns] [data-task-id]').count(), 2, 'вставленная копия показана в окне выборки');
  assert.equal((await scopeTaskIds(page, 'Скоуп')).length, 2, 'копия в скоупе выборки');
});

test('создание — одна undo-точка: задача и членство откатываются вместе', async (t) => {
  const page = await setup(t);
  await createSelection(page, 'Скоуп');
  await openTab(page, 'Задачи');
  await addTask(page, 'Первая');
  assert.equal((await scopeTaskIds(page, 'Скоуп')).length, 1, 'задача в скоупе');

  await page.keyboard.press('Control+KeyZ');
  await page.waitForTimeout(300);
  assert.equal(await page.locator('[data-board-columns] [data-task-id]').count(), 0, 'задача убрана');
  assert.equal((await scopeTaskIds(page, 'Скоуп')).length, 0, 'членство убрано той же точкой');
});

test('в «Плане» создание не даёт членства в скоупе', async (t) => {
  const page = await setup(t);
  await createSelection(page, 'Скоуп');
  // После создания выборки активен «План» — создаём задачу именно в нём.
  await page.locator('[data-board-columns] [data-task-id]').first().waitFor();
  await addTask(page, 'Вне скоупа');
  await page.locator('[data-board-columns] [data-task-id]', { hasText: 'Вне скоупа' }).waitFor();
  assert.equal((await scopeTaskIds(page, 'Скоуп')).length, 0, 'явного членства нет');
});

test('счётчик колонки в «Задачах» выборки считает скоуп, а не доску', async (t) => {
  const page = await setup(t, {
    tracks: [{ id: 'A', name: 'Огород' }, { id: 'B', name: 'Дом' }],
    tasks: [task('a1'), task('a2'), task('a3'), task('b1', { trackId: 'B' })],
  });
  await createSelection(page, 'Скоуп');
  await openTab(page, 'Задачи');
  await addTask(page, 'В скоупе');

  // В «Задачах» колонка держит только задачи выборки — счётчик равен им,
  // а не всем задачам колонки на доске (3 посторонние + одна в скоупе).
  await page.locator('[data-track-id="A"] [data-task-id]', { hasText: 'В скоупе' }).waitFor();
  assert.equal(await page.locator('[data-track-id="A"] [data-task-id]').count(), 1, 'в колонке одна задача выборки');
  assert.equal((await page.locator('[data-track-id="A"] .track-header__count').textContent())?.trim(), '1',
    'счётчик — задачи выборки, а не доски');
  assert.equal(await page.locator('[data-track-id="B"] .track-header__count').count(), 0,
    'вне скоупа задач нет — счётчик скрыт');

  // «План» — вся доска: счётчики снова полные числа колонок.
  await openTab(page, 'План');
  await page.locator('[data-track-id="A"] [data-task-id]').first().waitFor();
  assert.equal((await page.locator('[data-track-id="A"] .track-header__count').textContent())?.trim(), '4',
    'вне выборки колонка считает все свои задачи');
  assert.equal((await page.locator('[data-track-id="B"] .track-header__count').textContent())?.trim(), '1',
    'соседняя колонка считает свои задачи');
});
