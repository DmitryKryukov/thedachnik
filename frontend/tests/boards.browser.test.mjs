import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture, readStoredBoard } from './helpers/browser.mjs';

// Доски и выборки (эталон ноябрьской сборки): меню досок, MetaDialog
// (имя/иконка/цвет), тосты операций, импорт полного файла с метой
// (матчинг доски по имени), ввод Shift+S в поле имени.
const { setup } = createBrowserFixture({
  username: 'Boards QA', readySelector: '[data-task-id]',
  tracks: [{ id: 'A', name: 'Огород' }],
  tasks: [{ id: 't1', title: 'Полить', trackId: 'A', status: 'Open', createdAt: '2026-10-22T00:00:00Z' }],
});

async function openBoardsMenu(page) {
  await page.locator('.board-select__trigger').click();
  await page.locator('.board-select__popover').waitFor();
}

async function importFile(page, data) {
  await page.locator('.user-menu .main-header__icon-btn--avatar').click();
  await page.locator('.user-menu__popover').waitFor();
  await page.locator('.user-menu__file-input').setInputFiles({
    name: 'board.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
  });
}

test('селект досок: чип активной доски и список в поп-апе', async (t) => {
  const page = await setup(t);
  assert.equal((await page.locator('.board-select__trigger-label').textContent())?.trim(), 'Задачи');
  await openBoardsMenu(page);
  assert.deepEqual(await page.locator('.board-select__switch').allTextContents(), ['Задачи']);
  assert.ok(await page.locator('.board-select__add').isVisible(), '«Добавить доску» в списке');
});

test('Shift+S в поле имени набирает символ, а не сохраняет доску', async (t) => {
  const page = await setup(t);
  await openBoardsMenu(page);
  await page.locator('.board-select__add').click();
  const modal = page.locator('.modal-wrapper--open').filter({ hasText: 'Новая доска' });
  await modal.waitFor();
  const nameInput = modal.locator('input[placeholder="Название доски"]');
  await nameInput.click();
  // Shift+физ-S едет в поле как символ («Ы» на русской раскладке, «S» на английской).
  await nameInput.press('Shift+KeyS');
  assert.equal((await nameInput.inputValue()).length, 1, 'символ набран');
  assert.equal(await modal.count(), 1, 'модалка не закрылась');
  await nameInput.fill('Из поля');
  await page.getByRole('button', { name: 'Создать доску' }).click();
  await page.locator('.toast').filter({ hasText: 'Доска создана' }).last().waitFor();
});

// Shift+S сохраняет любую модалку, когда фокус вне полей ввода — даже на
// крестике шапки (он вне <form>): хоткей ловит всю верхнюю модалку, а не
// только её форму.
test('Shift+S с фокусом на крестике модалки создаёт доску', async (t) => {
  const page = await setup(t);
  await openBoardsMenu(page);
  await page.locator('.board-select__add').click();
  const modal = page.locator('.modal-wrapper--open').filter({ hasText: 'Новая доска' });
  await modal.waitFor();
  const nameInput = modal.locator('input[placeholder="Название доски"]');
  await nameInput.fill('Из хоткея');
  await nameInput.press('Shift+Tab');
  await page.keyboard.press('Shift+KeyS');
  await page.locator('.toast').filter({ hasText: 'Доска создана' }).last().waitFor();
});

test('Shift+S с фокусом на крестике модалки создаёт выборку', async (t) => {
  const page = await setup(t);
  await page.mouse.move(0, 0);
  await page.locator('.board-select__segments input[value="selection"]').evaluate((el) => el.parentElement.click());
  await page.locator('.board-select__popover').waitFor();
  await page.waitForTimeout(250);
  await page.getByRole('menuitem', { name: 'Создать выборку' }).click();
  const modal = page.locator('.modal-wrapper--open');
  await modal.waitFor();
  const nameInput = modal.locator('input[placeholder="Название выборки"]');
  await nameInput.fill('Хоткеем');
  await nameInput.press('Shift+Tab');
  await page.keyboard.press('Shift+KeyS');
  await page.locator('.toast', { hasText: 'Выборка создана' }).last().waitFor();
});

test('Shift+S с фокусом на крестике модалки создаёт колонку', async (t) => {
  const page = await setup(t);
  await page.keyboard.press('Shift+KeyT');
  const modal = page.locator('.modal-wrapper--open').filter({ hasText: 'Новый трек' });
  await modal.waitFor();
  const nameInput = modal.locator('input[placeholder="Название трека"]');
  await nameInput.fill('Хоткеем');
  await nameInput.press('Shift+Tab');
  await page.keyboard.press('Shift+KeyS');
  await page.locator('.toast', { hasText: 'Трек «Хоткеем» создан' }).last().waitFor();
});

test('создание доски: пустое имя получает «Новая доска», тост, переключение на новую', async (t) => {
  const page = await setup(t);
  await openBoardsMenu(page);
  await page.locator('.board-select__add').click();
  const modal = page.locator('.modal-wrapper--open').filter({ hasText: 'Новая доска' });
  await modal.waitFor();
  // Пустое имя не блокирует создание: доска становится «Новая доска».
  await page.getByRole('button', { name: 'Создать доску' }).click();
  await page.locator('.toast').filter({ hasText: 'Доска создана' }).last().waitFor();
  assert.equal((await page.locator('.board-select__trigger-label').textContent())?.trim(), 'Новая доска');
  await openBoardsMenu(page);
  await page.locator('.board-select__switch', { hasText: 'Задачи' }).click();
  await openBoardsMenu(page);
  await page.locator('.board-select__add').click();
  await modal.locator('input[placeholder="Название доски"]').fill('Инициативы');
  await page.getByRole('button', { name: 'Создать доску' }).click();
  await page.locator('.toast').filter({ hasText: 'Доска создана' }).last().waitFor();
  assert.equal((await page.locator('.board-select__trigger-label').textContent())?.trim(), 'Инициативы');
  // Новая доска пустая: колонок задач нет.
  assert.equal(await page.locator('[data-task-id]').count(), 0);
  await openBoardsMenu(page);
  assert.deepEqual(await page.locator('.board-select__switch').allTextContents(), ['Задачи', 'Новая доска', 'Инициативы']);
});

test('переключение доски меняет содержимое и возвращает своё', async (t) => {
  const page = await setup(t);
  await openBoardsMenu(page);
  await page.locator('.board-select__add').click();
  await page.locator('.modal-wrapper--open').locator('input[placeholder="Название доски"]').fill('Инициативы');
  await page.getByRole('button', { name: 'Создать доску' }).click();
  await page.locator('.toast', { hasText: 'Доска создана' }).waitFor();
  assert.equal(await page.locator('[data-task-id]').count(), 0);
  await openBoardsMenu(page);
  await page.locator('.board-select__switch', { hasText: 'Задачи' }).click();
  assert.equal(await page.locator('[data-task-id="t1"]').count(), 1, 'задачи первой доски на месте');
  assert.equal((await page.locator('.board-select__trigger-label').textContent())?.trim(), 'Задачи');
});

test('правка доски: карандаш открывает модалку, тост «Доска сохранена»', async (t) => {
  const page = await setup(t);
  await openBoardsMenu(page);
  await page.locator('.board-select__edit').first().click();
  const modal = page.locator('.modal-wrapper--open').filter({ hasText: 'Редактировать доску' });
  await modal.waitFor();
  const nameInput = modal.locator('input[placeholder="Название доски"]');
  assert.equal(await nameInput.inputValue(), 'Задачи');
  await nameInput.fill('Огород 2026');
  await page.getByRole('button', { name: 'Сохранить' }).click();
  await page.locator('.toast', { hasText: 'Доска сохранена' }).waitFor();
  assert.equal((await page.locator('.board-select__trigger-label').textContent())?.trim(), 'Огород 2026');
});

test('удаление доски: confirm с именем, тост, возврат на первую оставшуюся', async (t) => {
  const page = await setup(t);
  await openBoardsMenu(page);
  await page.locator('.board-select__add').click();
  await page.locator('.modal-wrapper--open').locator('input[placeholder="Название доски"]').fill('Временная');
  await page.getByRole('button', { name: 'Создать доску' }).click();
  await page.locator('.toast', { hasText: 'Доска создана' }).waitFor();
  await openBoardsMenu(page);
  await page.locator('.board-select__row', { hasText: 'Временная' }).locator('.board-select__edit').click();
  const modal = page.locator('.modal-wrapper--open').filter({ hasText: 'Редактировать доску' });
  await modal.waitFor();
  await modal.locator('.modal-footer__delete').click();
  const confirm = page.locator('.confirm-modal--open');
  await confirm.waitFor();
  assert.ok((await confirm.textContent())?.includes('«Временная»'), 'имя доски в тексте подтверждения');
  await confirm.getByRole('button', { name: 'Удалить' }).click();
  await page.locator('.toast', { hasText: 'Доска удалена' }).waitFor();
  assert.equal((await page.locator('.board-select__trigger-label').textContent())?.trim(), 'Задачи');
  await openBoardsMenu(page);
  assert.deepEqual(await page.locator('.board-select__switch').allTextContents(), ['Задачи']);
});

test('последнюю доску удалить нельзя: корзина disabled с тултипом', async (t) => {
  const page = await setup(t);
  await openBoardsMenu(page);
  await page.locator('.board-select__edit').first().click();
  const modal = page.locator('.modal-wrapper--open').filter({ hasText: 'Редактировать доску' });
  await modal.waitFor();
  await modal.locator('.modal-footer__delete').isDisabled();
  await modal.locator('.tooltip-anchor').hover();
  await page.locator('.tooltip', { hasText: 'Нельзя удалить последнюю доску' }).waitFor();
});

test('импорт с метой: новое имя создаёт доску, совпадающее — заменяет первую одноимённую', async (t) => {
  const page = await setup(t);
  await importFile(page, {
    version: 5, fragment: 'board', meta: { name: 'Из файла', icon: 'team' },
    tracks: [{ id: 'X', name: 'Импорт' }],
    tasks: [{ id: 'f1', title: 'Файловая', description: '', status: 'Open', createdAt: '2026-10-22T00:00:00Z', trackId: 'X' }],
    tags: [], types: [], assignees: [],
  });
  await page.locator('.toast', { hasText: 'Доска импортирована' }).waitFor();
  assert.equal((await page.locator('.board-select__trigger-label').textContent())?.trim(), 'Из файла');
  assert.equal(await page.locator('[data-task-id="f1"]').count(), 1);
  await openBoardsMenu(page);
  assert.deepEqual(await page.locator('.board-select__switch').allTextContents(), ['Задачи', 'Из файла']);

  // Замена по имени существующей доски (без учёта регистра).
  await page.keyboard.press('Escape');
  await importFile(page, {
    version: 5, fragment: 'board', meta: { name: 'из файла' },
    tracks: [{ id: 'X', name: 'Импорт' }],
    tasks: [{ id: 'f2', title: 'Заменено', description: '', status: 'Open', createdAt: '2026-10-22T00:00:00Z', trackId: 'X' }],
    tags: [], types: [], assignees: [],
  });
  await page.locator('.toast').filter({ hasText: 'Доска импортирована' }).last().waitFor();
  await openBoardsMenu(page);
  assert.deepEqual(await page.locator('.board-select__switch').allTextContents(), ['Задачи', 'из файла'], 'дубль не создаётся, мета из файла побеждает');
  const board = await readStoredBoard(page);
  assert.deepEqual(board.tasks.map((task) => task.title), ['Заменено'], 'содержимое заменено целиком');
});

test('правка выборки: «Сохранить» сразу переключает на сохранённую', async (t) => {
  const page = await setup(t);
  // Меню выборок открывается сегментом; мышь перед кликом убираем с
  // селекта (hover-состояние иначе гасит открытие), после — даём поп-апу
  // осесть.
  const openSelectionMenu = async () => {
    await page.mouse.move(0, 0);
    await page.locator('.board-select__segments input[value="selection"]').evaluate((el) => el.parentElement.click());
    await page.locator('.board-select__popover').waitFor();
    await page.waitForTimeout(250);
  };
  // Две выборки через меню выборок (сегмент «Вся доска» / имя выборки).
  for (const name of ['Один', 'Два']) {
    await openSelectionMenu();
    await page.getByRole('menuitem', { name: 'Создать выборку' }).click();
    const modal = page.locator('.modal-wrapper--open');
    await modal.waitFor();
    await modal.locator('input[placeholder="Название выборки"]').fill(name);
    await page.getByRole('button', { name: 'Создать выборку' }).click();
    await page.locator('.toast', { hasText: 'Выборка создана' }).last().waitFor();
  }
  // Переходим в «Один», правим «Два» — после «Сохранить» активна «Два».
  await openSelectionMenu();
  await page.getByRole('menuitem', { name: 'Один' }).click();
  await page.locator('.main-header__selection-tabs').waitFor();
  await openSelectionMenu();
  await page.locator('.board-select__row', { hasText: 'Два' }).locator('.board-select__edit').click();
  const modal = page.locator('.modal-wrapper--open').filter({ hasText: 'Редактировать выборку' });
  await modal.waitFor();
  await modal.locator('input[placeholder="Название выборки"]').fill('Два 2026');
  await page.getByRole('button', { name: 'Сохранить' }).click();
  await page.locator('.toast', { hasText: 'Выборка сохранена' }).waitFor();
  await page.locator('.board-select__segments').getByText('Два 2026').waitFor();
});
