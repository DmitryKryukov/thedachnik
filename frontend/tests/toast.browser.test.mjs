import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture } from './helpers/browser.mjs';

const { setup } = createBrowserFixture({
  selections: [],
  tracks: [{ id: 'A', name: 'Огород' }],
  tasks: [],
  username: 'Toast QA',
  height: 1100,
  readySelector: '.track__add-task',
  storage: 'legacy',
});

function modal(page) { return page.locator('.modal-wrapper--open').filter({ has: page.locator('.task-modal') }); }

async function addNewTask(page, title) {
  const button = page.getByRole('button', { name: 'Добавить задачу', exact: true }).first();
  // Кнопка живёт за нижней кромкой вьюпорта и выезжает по наведению на колонку.
  await button.locator('xpath=ancestor::section[contains(@class,"track")][1]').hover();
  await button.click();
  await modal(page).locator('.input--title').fill(title);
  await modal(page).locator('button[type="submit"]').click();
}

test('тост создания: ширина 400px, иконка, крестик и стартовый случайный поворот', async (t) => {
  const page = await setup(t);
  await addNewTask(page, 'Новая');
  const toast = page.locator('.toast', { hasText: '«Новая» создана' });
  await toast.waitFor();

  assert.equal(await toast.evaluate((el) => el.classList.contains('toast--created')), true);
  assert.equal(await toast.evaluate((el) => el.clientWidth), 400, 'ширина тоста 400px');
  await toast.locator('.toast__icon svg').waitFor();
  await toast.locator('.toast__close').waitFor();

  const icon = await toast.locator('.toast__icon').boundingBox();
  const content = await toast.locator('.toast__content').boundingBox();
  const close = await toast.locator('.toast__close').boundingBox();
  assert.ok(Math.abs(content.x - (icon.x + icon.width) - 4) < 1, 'отступ от иконки до текста 4px');
  assert.ok(Math.abs(close.x - (content.x + content.width) - 10) < 1, 'отступ от текста до креста 10px');

  const burst = await toast.evaluate((el) => parseFloat(getComputedStyle(el).getPropertyValue('--toast-burst')));
  assert.ok(burst >= -5.5 && burst <= 5.5, `--toast-burst в диапазоне ±5°, получено ${burst}`);
});

test('undo и redo используют свои иконки и сообщения', async (t) => {
  const page = await setup(t);
  await addNewTask(page, 'Новая');
  await page.locator('.toast').first().waitFor();

  await page.keyboard.press('Control+KeyZ');
  const undo = page.locator('.toast', { hasText: 'Создание задачи отменено' });
  await undo.waitFor();
  assert.equal(await undo.evaluate((el) => el.classList.contains('toast--undo')), true);
  await undo.locator('.toast__icon svg').waitFor();

  await page.keyboard.press('Control+KeyY');
  const redo = page.locator('.toast', { hasText: 'Создание задачи возвращено' });
  await redo.waitFor();
  assert.equal(await redo.evaluate((el) => el.classList.contains('toast--redo')), true);
  await redo.locator('.toast__icon svg').waitFor();
});

test('крестик закрывает тост', async (t) => {
  const page = await setup(t);
  await addNewTask(page, 'Новая');
  const toast = page.locator('.toast').first();
  await toast.waitFor();
  await toast.locator('.toast__close').click();
  await toast.waitFor({ state: 'detached' });
});

test('react-hot-toast: контейнер смонтирован, стопка и синхронный сдвиг соседа при закрытии', async (t) => {
  const page = await setup(t);
  await addNewTask(page, 'Первая');
  const first = page.locator('.toast', { hasText: '«Первая» создана' });
  await first.waitFor();
  assert.equal(await page.locator('[data-rht-toaster]').count(), 1, 'контейнер react-hot-toast на странице');

  await addNewTask(page, 'Вторая');
  const second = page.locator('.toast', { hasText: '«Вторая» создана' });
  await second.waitFor();
  await page.waitForTimeout(400); // даём пакетной анимации стакинга закончиться
  assert.equal(await page.locator('.toast').count(), 2, 'два тоста в одной стопке');

  const firstTop = (await first.boundingBox()).y;
  const secondTop = (await second.boundingBox()).y;
  assert.ok(secondTop > firstTop, 'новейший тост ниже (стопка снизу вверх)');

  // Закрываем нижний (новейший) — верхний съезжает вниз, к нижнему краю.
  const before = firstTop;
  await second.locator('.toast__close').click();
  await second.waitFor({ state: 'detached' });
  await page.waitForTimeout(500);
  const after = (await first.boundingBox()).y;
  assert.ok(after > before, `сосед сдвигается синхронно при закрытии (было ${before}, стало ${after})`);
  assert.equal(await page.locator('.toast').count(), 1, 'после закрытия остался один тост');
});

test('страница /notifications: все тосты в дизайне Figma, номер снаружи', async (t) => {
  const page = await setup(t);
  await page.goto(new URL('notifications', page.url()).href, { waitUntil: 'domcontentloaded' });
  const items = page.locator('.notifications__item');
  await items.first().waitFor();
  const count = await items.count();
  assert.ok(count >= 50, `справочник полный: не меньше 50 тостов (сейчас ${count})`);

  // Дизайн Figma — для каждого тоста: номер снаружи (сквозной, от 1),
  // статичная карточка, иконка, крест, номер не внутри тоста.
  for (let index = 0; index < count; index++) {
    const item = items.nth(index);
    const toast = item.locator('.toast');
    await toast.waitFor();
    assert.equal(await item.locator('.notifications__num').textContent(), String(index + 1), `сквозная нумерация, позиция ${index + 1}`);
    assert.equal(await toast.evaluate((el) => el.classList.contains('toast--static')), true, `справочный тост без анимации, позиция ${index + 1}`);
    await toast.locator('.toast__icon svg').waitFor();
    assert.equal(await toast.locator('.toast__close').count(), 1, `виден крест, позиция ${index + 1}`);
    assert.equal(await item.locator('.toast .notifications__num').count(), 0, `номер не внутри тоста, позиция ${index + 1}`);
  }

  // Опасные уведомления (заголовок + подпись, иконка ошибки) ищем по тексту,
  // а не по позиции — добавление нового тоста в справочник не ломает проверку.
  const danger = [
    ['Не удалось импортировать доску', null],
    ['Не удалось импортировать доску', 'Версия файла не поддерживается'],
    ['Не удалось импортировать доску', 'В файле повторяются айдишники'],
    ['Не удалось импортировать доску', 'Задача ссылается на отсутствующий трек'],
    ['Что-то пошло не так', 'Изменения могут потеряться: экспортируйте их перед закрытием'],
  ];
  const rendered = await items.evaluateAll((els) => els.map((el) => ({
    title: el.querySelector('.toast__label')?.textContent ?? '',
    detail: el.querySelector('.toast__detail')?.textContent ?? '',
    error: el.querySelector('.toast')?.classList.contains('toast--error') ?? false,
  })));
  for (const [title, detail] of danger) {
    const found = rendered.filter((row) => row.title === title && row.detail === (detail ?? ''));
    assert.equal(found.length, 1, `нашёлся ровно один: «${title}» / «${detail ?? 'без подписи'}»`);
    assert.equal(found[0].error, true, `иконка по смыслу: «${title}» / «${detail ?? 'без подписи'}»`);
  }
});