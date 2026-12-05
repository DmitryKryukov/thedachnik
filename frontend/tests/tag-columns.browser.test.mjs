import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture, readStoredBoard, tagSectionKey, EMPTY_SECTION_KEY, runTaskEdit } from './helpers/browser.mjs';

const tasks = [
  { id: 't1', title: 'Полить', trackId: 'A', status: 'Open', createdAt: '2026-10-22T00:00:00Z', tags: ['Сад'] },
  { id: 't2', title: 'Вскопать', trackId: 'A', status: 'Open', createdAt: '2026-10-22T00:00:00Z', tags: ['Сад'] },
  { id: 't3', title: 'Купить', trackId: 'A', status: 'Open', createdAt: '2026-10-22T00:00:00Z', tags: ['Дом'] },
];

const { setup } = createBrowserFixture({
  username: 'Tag QA', readySelector: '[data-task-id]',
  tracks: [{ id: 'A', name: 'Огород' }],
  tasks,
});

const switchToTags = (page) => page.locator('.main-header__cut-set label:has-text("Теги")').click();
const column = (page, name) => page.locator(`[data-section-id="${tagSectionKey(name)}"]`);
const openContextMenu = async (page, name) => {
  await column(page, name).locator('.track__name').click({ button: 'right' });
  await page.locator('.track-context-menu').waitFor();
};

test('автозавершение тега: перенос в колонку закрывает задачу в той же undo-точке', async (t) => {
  const page = await setup(t, { tags: [{ name: 'Сад', completeOnAdd: true }, { name: 'Дом' }] });
  await switchToTags(page);
  const source = await column(page, 'Дом').locator('[data-task-id="t3"]').boundingBox();
  const target = await column(page, 'Сад').boundingBox();
  await page.mouse.move(source.x + source.width / 2, source.y + 10);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2);
  await page.locator('.drag-ghost').waitFor();
  await page.mouse.up();
  await page.locator('.drag-ghost').waitFor({ state: 'detached' });
  const stored = await readStoredBoard(page);
  const moved = stored.tasks.find((task) => task.id === 't3');
  assert.deepEqual(moved.tags, ['Сад'], 'источник снят, цель добавлена');
  assert.equal(moved.status, 'Closed', 'автоматика закрыла задачу');
  await page.keyboard.press('Control+z');
  const undone = (await readStoredBoard(page)).tasks.find((task) => task.id === 't3');
  assert.equal(undone.status, 'Open', 'undo отменило перенос вместе с завершением');
  assert.deepEqual(undone.tags, ['Дом']);
});

test('буфер в фокус-меню задачи: вырезать/копировать/вставить как в разрезе треков', async (t) => {
  const page = await setup(t);
  await switchToTags(page);
  await column(page, 'Сад').locator('[data-task-id="t1"]').click({ button: 'right' });
  await page.locator('.task-context-menu').waitFor();
  assert.equal(await page.locator('.task-context-menu__item:has-text("Вырезать задачу")').count(), 1);
  assert.equal(await page.locator('.task-context-menu__item:has-text("Вставить")').isDisabled(), true, 'без скопированной задачи «Вставить» задизейблена');
  await page.keyboard.press('Escape');
  await page.locator('.task-context-menu').waitFor({ state: 'detached' });

  await column(page, 'Сад').locator('[data-task-id="t1"]').click({ button: 'right' });
  await page.locator('.task-context-menu').waitFor();
  await page.locator('.task-context-menu__item:has-text("Копировать")').click();
  await page.locator('.task-context-menu').waitFor({ state: 'detached' });
  await column(page, 'Сад').locator('[data-task-id="t2"]').click({ button: 'right' });
  await page.locator('.task-context-menu').waitFor();
  assert.equal(await page.locator('.task-context-menu__item:has-text("Вставить")').isDisabled(), false);
  await page.locator('.task-context-menu__item:has-text("Вставить")').click();
  await page.locator('.task-context-menu').waitFor({ state: 'detached' });
  const stored = await readStoredBoard(page);
  const copy = stored.tasks.find((task) => task.id !== 't1' && task.title === 'Полить');
  assert.equal(copy.trackId, 'A', 'копия встаёт в трек задачи-цели');
  assert.deepEqual(copy.tags, ['Сад'], 'копия хранит тэги скопированной задачи');
  assert.equal(stored.tasks.findIndex((task) => task.id === 't2') + 1, stored.tasks.findIndex((task) => task.id === copy.id), 'копия стоит сразу после цели');
});

test('создание тега: кнопка колонки, числитель, тост и справочник', async (t) => {
  const page = await setup(t);
  await switchToTags(page);
  // «Без тегов» — первая колонка разреза.
  assert.equal(await page.locator('[data-board-columns] [data-section-id]').first().getAttribute('data-section-id'), 'empty:');
  await page.locator('.track--new').click();
  const modal = page.locator('.modal-wrapper--open');
  await modal.waitFor();
  assert.equal(await modal.locator('.modal__title').textContent(), 'Новый тег');
  await modal.locator('.input--track').fill('Сад');
  await modal.locator('button[type="submit"]').click();
  await modal.waitFor({ state: 'detached' });
  await page.locator('.toast', { hasText: 'Тег «Сад 2» создан' }).waitFor();
  await column(page, 'Сад 2').waitFor();
  const stored = await readStoredBoard(page);
  assert.deepEqual(stored.tags.map((tag) => tag.name), ['Дом', 'Сад', 'Сад 2']);
});

test('меню тега: состав как у трека, вырезание снимает тег, дубль и архив', async (t) => {
  const page = await setup(t);
  await switchToTags(page);
  await openContextMenu(page, 'Сад');
  const menu = page.locator('.track-context-menu');
  assert.deepEqual(await menu.locator('.track-menu__item-label').allTextContents(), [
    'Добавить задачу', 'Правка задач', 'Перенести задачи',
    'Снять тег со всех задач',
    'Редактировать тег', 'Дублировать тег', 'Экспортировать колонку...',
    'Сортировать', 'Архивировать задачи', 'Архивировать тег',
  ]);
  await runTaskEdit(page, 'Вырезать');
  await page.locator('.toast', { hasText: 'Задачи вырезаны:' }).waitFor();
  let stored = await readStoredBoard(page);
  assert.equal(stored.tasks.find((task) => task.id === 't1').tags, undefined);
  assert.equal(stored.tags.find((tag) => tag.name === 'Сад').archived, undefined, 'тег остаётся на доске');
  await page.keyboard.press('Control+z');
  stored = await readStoredBoard(page);
  assert.deepEqual(stored.tasks.find((task) => task.id === 't1').tags, ['Сад']);

  // Клик по крестику меню не открывает правку тега: меню открывается и
  // по клику, и по ПКМ в пустой области колонки (над первой карточкой).
  await column(page, 'Сад').locator('.track-header__menu-btn').click();
  await page.locator('.track-menu__popover').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.track-menu__popover').waitFor({ state: 'detached' });
  const садBox = await column(page, 'Сад').boundingBox();
  const firstTask = await column(page, 'Сад').locator('[data-task-id="t1"]').boundingBox();
  await page.mouse.click(садBox.x + садBox.width / 2, firstTask.y - 6, { button: 'right' });
  await page.locator('.track-context-menu').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.track-context-menu').waitFor({ state: 'detached' });

  await openContextMenu(page, 'Сад');
  await page.locator('.track-context-menu button:has-text("Дублировать тег")').click();
  await page.locator('.toast', { hasText: 'Тег «Сад» продублирован' }).waitFor();
  await column(page, 'Сад 2').waitFor();
  stored = await readStoredBoard(page);
  const copyTask = stored.tasks.find((task) => task.tags?.includes('Сад 2'));
  assert.equal(stored.tasks.filter((task) => task.tags?.includes('Сад 2')).length, 2);
  assert.equal(copyTask.title, 'Полить (копия)', 'дубль задачи помечен «(копия)» по настройке');
  assert.equal(stored.tasks.find((task) => task.id === 't1').tags.includes('Сад'), true, 'оригинал не тронут');

  // «Снять тег со всех задач» — первый уровень меню, под «Перенести задачи»:
  // очищает колонку, оставляя задачи в треках.
  await openContextMenu(page, 'Сад');
  await page.locator('.track-context-menu button:has-text("Снять тег со всех задач")').click();
  await page.locator('.toast', { hasText: 'Тег «Сад» снят со всех задач' }).waitFor();
  stored = await readStoredBoard(page);
  assert.equal(stored.tasks.filter((task) => task.tags?.includes('Сад')).length, 0);
  assert.equal(stored.tags.find((tag) => tag.name === 'Сад').archived, undefined);
  await page.keyboard.press('Control+z');
  stored = await readStoredBoard(page);
  assert.equal(stored.tasks.filter((task) => task.tags?.includes('Сад')).length, 2);

  await openContextMenu(page, 'Сад 2');
  await page.locator('.track-context-menu button:has-text("Архивировать тег")').click();
  await page.locator('.toast', { hasText: 'Тег «Сад 2» архивирован' }).waitFor();
  await column(page, 'Сад 2').waitFor({ state: 'detached' });
  stored = await readStoredBoard(page);
  assert.equal(stored.tags.find((tag) => tag.name === 'Сад 2').archived, true);
  assert.equal(stored.tasks.filter((task) => task.tags?.includes('Сад 2')).length, 0, 'архив снимает тег с задач');
});

test('клик по шапке открывает правку: переименование уникализирует и переписывает задачи', async (t) => {
  const page = await setup(t);
  await switchToTags(page);
  await column(page, 'Дом').locator('.track__name').click();
  const modal = page.locator('.modal-wrapper--open');
  await modal.waitFor();
  assert.equal(await modal.locator('.modal__title').textContent(), 'Редактировать тег');
  await modal.locator('.input--track').fill('Сад');
  await modal.locator('button[type="submit"]').click();
  await modal.waitFor({ state: 'detached' });
  await page.locator('.toast', { hasText: 'Тег «Сад 2» сохранён' }).waitFor();
  await column(page, 'Сад 2').waitFor();
  const stored = await readStoredBoard(page);
  assert.deepEqual(stored.tasks.find((task) => task.id === 't3').tags, ['Сад 2']);
});

test('драг колонки тега меняет порядок, «Без тегов» остаётся первой', async (t) => {
  const page = await setup(t);
  await switchToTags(page);
  // Вывод: [Без тегов, Дом, Сад]. Тянем «Дом» за правый край «Сада» —
  // в конец: [Без тегов, Сад, Дом].
  const source = await column(page, 'Дом').boundingBox();
  const target = await column(page, 'Сад').boundingBox();
  await page.mouse.move(source.x + source.width / 2, source.y + 20);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width - 30, target.y + 20);
  await page.locator('.drag-ghost').waitFor();
  await page.mouse.up();
  await page.locator('.drag-ghost').waitFor({ state: 'detached' });
  const stored = await readStoredBoard(page);
  assert.deepEqual(stored.tags.filter((tag) => !tag.archived).map((tag) => tag.name), ['Сад', 'Дом']);
  assert.equal(await page.locator('[data-board-columns] [data-section-id]').first().getAttribute('data-section-id'), 'empty:');
});

test('ярлыки: Alt+Shift-драг колонки дублирует тег, задачи получают дополнительный тег', async (t) => {
  const page = await setup(t, { tags: [{ name: 'Сад' }, { name: 'Дом' }] });
  await switchToTags(page);
  const source = await column(page, 'Дом').locator('.track__name').boundingBox();
  const target = await column(page, 'Сад').boundingBox();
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
  await page.locator('.toast', { hasText: 'Добавлен дублирующий тег' }).waitFor();
  await column(page, 'Дом 2').waitFor();
  const stored = await readStoredBoard(page);
  // Задачи не копируются — те же три сущности.
  assert.equal(stored.tasks.length, 3);
  const buy = stored.tasks.find((task) => task.id === 't3');
  assert.deepEqual([...buy.tags].sort(), ['Дом', 'Дом 2']);
  assert.equal(stored.tasks.filter((task) => (task.tags ?? []).includes('Дом 2')).length, 1);
  assert.ok(stored.tags.some((tag) => tag.name === 'Дом 2'));
  // Undo возвращает и сущность, и ярлыки одной точкой.
  await page.keyboard.press('Control+z');
  const undone = await readStoredBoard(page);
  assert.equal(undone.tags.some((tag) => tag.name === 'Дом 2'), false);
  assert.deepEqual(undone.tasks.find((task) => task.id === 't3').tags, ['Дом']);
});

test('свитч ярлыков выключен: Alt+Shift дублирует колонку с задачами', async (t) => {
  const page = await setup(t, {
    tags: [{ name: 'Сад' }, { name: 'Дом' }],
    settings: { dk_shortcut_duplicate_enabled: 'false' },
  });
  await switchToTags(page);
  const source = await column(page, 'Дом').locator('.track__name').boundingBox();
  const target = await column(page, 'Сад').boundingBox();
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
  await column(page, 'Дом 2').waitFor();
  const stored = await readStoredBoard(page);
  // Обычный альт-дубль: задачи скопированы, копия несёт только новый тег.
  assert.equal(stored.tasks.length, 4);
  const original = stored.tasks.find((task) => task.id === 't3');
  assert.deepEqual(original.tags, ['Дом']);
  const copies = stored.tasks.filter((task) => (task.tags ?? []).includes('Дом 2'));
  assert.equal(copies.length, 1);
  assert.deepEqual(copies[0].tags, ['Дом 2']);
});

test('меню колонки «Без тегов»: буфер как у сущностей, вырезание архивирует, вставка чистит теги', async (t) => {
  const noneTasks = [...tasks,
    { id: 't4', title: 'Отнести', trackId: 'A', status: 'Open', createdAt: '2026-10-22T00:00:00Z' }];
  const page = await setup(t, { tasks: noneTasks });
  await switchToTags(page);
  const noneColumn = page.locator(`[data-section-id="${EMPTY_SECTION_KEY}"]`);
  await noneColumn.locator('.track__name').click({ button: 'right' });
  const menu = page.locator('.track-context-menu');
  await menu.waitFor();
  // Состав как у сущностных меню, но без правки/дубля/архива сущности:
  // последним пунктом стоит «Архивировать задачи».
  assert.deepEqual(await menu.locator('.track-menu__item-label').allTextContents(), [
    'Добавить задачу', 'Правка задач', 'Перенести задачи', 'Экспортировать колонку...', 'Архивировать задачи',
  ]);
  await menu.locator('.track-menu__item:has-text("Правка задач")').hover();
  const noneFlyout = page.locator('.track-edit-menu');
  await noneFlyout.waitFor();
  assert.equal(await noneFlyout.locator('.track-menu__item:has-text("Вставить")').isDisabled(), true, 'вставка без буфера задизейблена');
  await page.keyboard.press('Escape');
  await page.locator('.track-context-menu').waitFor({ state: 'detached' });

  // Копирование «без тега» кладёт задачу в буфер: вставка становится доступной.
  await noneColumn.locator('.track__name').click({ button: 'right' });
  await page.locator('.track-context-menu').waitFor();
  await runTaskEdit(page, 'Копировать');
  await page.locator('.toast', { hasText: 'Задачи скопированы:' }).waitFor();

  // Вставка в «Без тегов» кладёт копию без тегов, задача остаётся в треке.
  await noneColumn.locator('.track__name').click({ button: 'right' });
  await page.locator('.track-context-menu').waitFor();
  await runTaskEdit(page, 'Вставить');
  await page.locator('.toast', { hasText: 'Задачи вставлены:' }).waitFor();
  let stored = await readStoredBoard(page);
  const pasted = stored.tasks.find((task) => task.title === 'Отнести' && task.id !== 't4');
  assert.ok(pasted, 'копия задачи появилась');
  assert.equal(pasted.tags, undefined, 'в «Без тегов» вставка приходит без тегов');
  assert.equal(pasted.trackId, 'A', 'трек не меняется');
  await page.keyboard.press('Control+z');
  await page.locator('.toast', { hasText: 'Вставка задач в «Без …» отменена' }).waitFor();

  // Вырезание убирает задачу из колонки (архив), задача в буфере.
  await noneColumn.locator('.track__name').click({ button: 'right' });
  await page.locator('.track-context-menu').waitFor();
  await runTaskEdit(page, 'Вырезать');
  await page.locator('.toast', { hasText: 'Задачи вырезаны:' }).waitFor();
  stored = await readStoredBoard(page);
  assert.equal(stored.tasks.find((task) => task.id === 't4').archived, true, 'вырезание из «Без …» архивирует');
  assert.equal(await noneColumn.locator('[data-task-id]').count(), 0, 'колонка опустела');
  await page.keyboard.press('Control+z');
  stored = await readStoredBoard(page);
  assert.equal(stored.tasks.find((task) => task.id === 't4').archived, undefined, 'undo возвращает задачу');

  // «Архивировать задачи» — тот же предикат без буфера.
  await noneColumn.locator('.track__name').click({ button: 'right' });
  await page.locator('.track-context-menu button:has-text("Архивировать задачи")').click();
  await page.locator('.toast', { hasText: 'Задачи архивированы' }).waitFor();
  stored = await readStoredBoard(page);
  assert.equal(stored.tasks.find((task) => task.id === 't4').archived, true);
});
