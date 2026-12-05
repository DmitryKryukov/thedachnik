import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture, readStoredBoard, assigneeSectionKey, assigneeSectionKeyByName, runTaskEdit } from './helpers/browser.mjs';

const tasks = [
  { id: 't1', title: 'Полить', trackId: 'A', status: 'Open', createdAt: '2026-10-22T00:00:00Z', assignees: ['Ася'] },
  { id: 't2', title: 'Вскопать', trackId: 'A', status: 'Open', createdAt: '2026-10-22T00:00:00Z', assignees: ['Ася'] },
  { id: 't3', title: 'Купить', trackId: 'A', status: 'Open', createdAt: '2026-10-22T00:00:00Z', assignees: ['Оля'] },
];

const { setup } = createBrowserFixture({
  username: 'Assignee QA', readySelector: '[data-task-id]',
  tracks: [{ id: 'A', name: 'Огород' }],
  tasks,
});

const switchToAssignees = (page) => page.locator('.main-header__cut-set label:has-text("Исполнители")').click();
const columnById = (page, id) => page.locator(`[data-section-id="${assigneeSectionKey(id)}"]`);
const columnByName = async (page, name) => page.locator(`[data-section-id="${await assigneeSectionKeyByName(page, name)}"]`);
const openContextMenu = async (page, name) => {
  await (await columnByName(page, name)).locator('.track__name').click({ button: 'right' });
  await page.locator('.track-context-menu').waitFor();
};
// id сущности по имени (для однофамильцев — фильтр по дополнительному условию).
const idsByName = async (page, name) => {
  const board = await readStoredBoard(page);
  return (board.assignees ?? []).filter((item) => item.name === name).map((item) => item.id);
};

const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64');

test('меню исполнителя: состав как у трека, вырезание снимает исполнителя, дубль и архив', async (t) => {
  const page = await setup(t);
  await switchToAssignees(page);
  await openContextMenu(page, 'Ася');
  const menu = page.locator('.track-context-menu');
  assert.deepEqual(await menu.locator('.track-menu__item-label').allTextContents(), [
    'Добавить задачу', 'Правка задач', 'Перенести задачи',
    'Снять исполнителя',
    'Редактировать', 'Дублировать', 'Экспортировать колонку...',
    'Сортировать', 'Архивировать задачи', 'Архивировать исполнителя',
  ]);
  await runTaskEdit(page, 'Вырезать');
  await page.locator('.toast', { hasText: 'Задачи вырезаны:' }).waitFor();
  let stored = await readStoredBoard(page);
  assert.equal(stored.tasks.find((task) => task.id === 't1').assignees, undefined);
  assert.equal((await idsByName(page, 'Ася')).length, 1, 'исполнитель остаётся на доске');
  await page.keyboard.press('Control+z');
  stored = await readStoredBoard(page);
  assert.ok(stored.tasks.find((task) => task.id === 't1').assignees?.length, 'undo возвращает значение');

  // Клик по крестику меню не открывает правку: меню открывается и по клику,
  // и по ПКМ в пустой области колонки (над первой карточкой).
  await (await columnByName(page, 'Ася')).locator('.track-header__menu-btn').click();
  await page.locator('.track-menu__popover').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.track-menu__popover').waitFor({ state: 'detached' });
  const columnBox = await (await columnByName(page, 'Ася')).boundingBox();
  const firstTask = await (await columnByName(page, 'Ася')).locator('[data-task-id="t1"]').boundingBox();
  await page.mouse.click(columnBox.x + columnBox.width / 2, firstTask.y - 6, { button: 'right' });
  await page.locator('.track-context-menu').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.track-context-menu').waitFor({ state: 'detached' });

  await openContextMenu(page, 'Ася');
  await page.locator('.track-context-menu button:has-text("Дублировать")').click();
  await page.locator('.toast', { hasText: 'Исполнитель продублирован' }).waitFor();
  stored = await readStoredBoard(page);
  // Имена могут повторяться: числителя нет, копия зовётся так же.
  const asyaIds = await idsByName(page, 'Ася');
  assert.equal(asyaIds.length, 2);
  const copyTask = stored.tasks.find((task) => task.title === 'Полить (копия)');
  const copyId = copyTask.assignees.find((id) => asyaIds.includes(id));
  const originalId = asyaIds.find((id) => id !== copyId);
  // Фото дефолтного исполнителя дублируется: копия несёт ссылку на сидовый
  // ассет, оригинал остаётся без аватара в снимке.
  assert.equal(stored.assignees.find((item) => item.id === copyId).avatar, 'seed:asya');
  assert.equal(stored.assignees.find((item) => item.id === originalId).avatar, undefined);
  assert.equal(stored.tasks.filter((task) => task.assignees?.includes(copyId)).length, 2);
  assert.ok(stored.tasks.find((task) => task.id === 't1').assignees?.includes(originalId), 'оригинал не тронут');

  // «Снять исполнителя со всех задач» — первый уровень меню, под «Перенести
  // задачи»: очищает колонку копии, задачи в треках.
  await columnById(page, copyId).locator('.track__name').click({ button: 'right' });
  await page.locator('.track-context-menu button:has-text("Снять исполнителя")').click();
  await page.locator('.toast', { hasText: 'Исполнитель снят со всех задач' }).waitFor();
  stored = await readStoredBoard(page);
  assert.equal(stored.tasks.filter((task) => task.assignees?.includes(copyId)).length, 0);
  await page.keyboard.press('Control+z');
  stored = await readStoredBoard(page);
  assert.equal(stored.tasks.filter((task) => task.assignees?.includes(copyId)).length, 2);

  await columnById(page, copyId).locator('.track__name').click({ button: 'right' });
  await page.locator('.track-context-menu button:has-text("Архивировать исполнителя")').click();
  await page.locator('.toast', { hasText: 'Исполнитель архивирован' }).waitFor();
  await columnById(page, copyId).waitFor({ state: 'detached' });
  stored = await readStoredBoard(page);
  assert.equal(stored.assignees.find((item) => item.id === copyId).archived, true);
  assert.equal(stored.tasks.filter((task) => task.assignees?.includes(copyId)).length, 0, 'архив снимает значение');
});

test('клик по шапке открывает правку: переименование не переписывает задачи', async (t) => {
  const page = await setup(t);
  await switchToAssignees(page);
  await (await columnByName(page, 'Оля')).locator('.track__name').click();
  const modal = page.locator('.modal-wrapper--open');
  await modal.waitFor();
  assert.equal(await modal.locator('.modal__title').textContent(), 'Редактировать исполнителя');
  await modal.locator('.input--track').fill('Ольга');
  await modal.locator('button[type="submit"]').click();
  await modal.waitFor({ state: 'detached' });
  await page.locator('.toast', { hasText: 'Исполнитель сохранён' }).waitFor();
  await (await columnByName(page, 'Ольга')).waitFor();
  const stored = await readStoredBoard(page);
  const olyaId = (await idsByName(page, 'Ольга'))[0];
  assert.deepEqual(stored.tasks.find((task) => task.id === 't3').assignees, [olyaId], 'значение задачи — id, не имя');
  // Предустановленный портрет сида без правок не записывается в снимок.
  assert.equal(stored.assignees.find((item) => item.id === olyaId).avatar, undefined);
});

test('драг колонки меняет порядок, «Без исполнителя» остаётся первой', async (t) => {
  const page = await setup(t);
  await switchToAssignees(page);
  // Вывод: [Без исполнителя, Ася, Влад, Оля, Дима]. Тянем «Олю» за правый
  // край колонки «Ася» — встаёт сразу после неё.
  const source = await (await columnByName(page, 'Оля')).boundingBox();
  const target = await (await columnByName(page, 'Ася')).boundingBox();
  await page.mouse.move(source.x + source.width / 2, source.y + 20);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width - 30, target.y + 20);
  await page.locator('.drag-ghost').waitFor();
  await page.mouse.up();
  await page.locator('.drag-ghost').waitFor({ state: 'detached' });
  const stored = await readStoredBoard(page);
  assert.deepEqual(stored.assignees.filter((item) => !item.archived).map((item) => item.id),
    ['asya', 'olya', 'vlad', 'dima']);
  assert.equal(await page.locator('[data-board-columns] [data-section-id]').first().getAttribute('data-section-id'), 'empty:');
});

test('ярлыки: Alt+Shift-драг колонки дублирует исполнителя, задачи получают дополнительное значение', async (t) => {
  const page = await setup(t);
  await switchToAssignees(page);
  const source = await (await columnByName(page, 'Оля')).locator('.track__name').boundingBox();
  const target = await (await columnByName(page, 'Ася')).boundingBox();
  await page.keyboard.down('Alt');
  await page.keyboard.down('Shift');
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x + 10, target.y + 20);
  await page.locator('.drag-ghost').waitFor();
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await page.keyboard.up('Shift');
  await page.locator('.drag-ghost').waitFor({ state: 'detached' });
  await page.locator('.toast', { hasText: 'Добавлен дублирующий исполнитель' }).waitFor();
  const stored = await readStoredBoard(page);
  // Задачи не копируются — те же три сущности.
  assert.equal(stored.tasks.length, 3);
  const [copyId] = await idsByName(page, 'Оля').then((ids) => ids.filter((id) => id !== 'olya'));
  const buy = stored.tasks.find((task) => task.id === 't3');
  assert.deepEqual(buy.assignees, ['olya', copyId]);
  assert.equal(stored.tasks.filter((task) => task.assignees?.includes(copyId)).length, 1);
  // Undo возвращает и сущность, и ярлыки одной точкой.
  await page.keyboard.press('Control+z');
  const undone = await readStoredBoard(page);
  assert.equal(undone.assignees.filter((item) => item.name === 'Оля').length, 1);
  assert.deepEqual(undone.tasks.find((task) => task.id === 't3').assignees, ['olya']);
});

test('свитч ярлыков выключен: Alt+Shift дублирует колонку с задачами', async (t) => {
  const page = await setup(t, { settings: { dk_shortcut_duplicate_enabled: 'false' } });
  await switchToAssignees(page);
  const source = await (await columnByName(page, 'Оля')).locator('.track__name').boundingBox();
  const target = await (await columnByName(page, 'Ася')).boundingBox();
  await page.keyboard.down('Alt');
  await page.keyboard.down('Shift');
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x + 10, target.y + 20);
  await page.locator('.drag-ghost').waitFor();
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await page.keyboard.up('Shift');
  await page.locator('.drag-ghost').waitFor({ state: 'detached' });
  const stored = await readStoredBoard(page);
  // Обычный альт-дубль: задачи скопированы, копия несёт только нового исполнителя.
  assert.equal(stored.tasks.length, 4);
  const [copyId] = await idsByName(page, 'Оля').then((ids) => ids.filter((id) => id !== 'olya'));
  const original = stored.tasks.find((task) => task.id === 't3');
  assert.deepEqual(original.assignees, ['olya']);
  const copies = stored.tasks.filter((task) => task.assignees?.includes(copyId));
  assert.equal(copies.length, 1);
  assert.deepEqual(copies[0].assignees, [copyId]);
});

test('создание исполнителя: кнопка колонки, портрет по драгу файла и справочник', async (t) => {
  const page = await setup(t);
  await switchToAssignees(page);
  await page.locator('.track--new').click();
  const modal = page.locator('.modal-wrapper--open');
  await modal.waitFor();
  assert.equal(await modal.locator('.modal__title').textContent(), 'Новый исполнитель');
  // Драг файла на окно при открытой модалке молча заменяет портрет.
  await modal.locator('.assignee-upload__input').setInputFiles({
    name: 'portrait.png', mimeType: 'image/png', buffer: PNG_1PX,
  });
  await modal.locator('.assignee-upload__preview--filled img').waitFor();
  await modal.locator('.input--track').fill('Пётр');
  await modal.locator('button[type="submit"]').click();
  await modal.waitFor({ state: 'detached' });
  await page.locator('.toast', { hasText: 'Исполнитель создан' }).waitFor();
  const stored = await readStoredBoard(page);
  const petr = stored.assignees.find((item) => item.name === 'Пётр');
  assert.ok(petr, 'сущность создана');
  assert.ok(petr.avatar?.startsWith('data:image/'), 'портрет лежит на сущности (пережат в webp)');
  await columnById(page, petr.id).waitFor();
});
