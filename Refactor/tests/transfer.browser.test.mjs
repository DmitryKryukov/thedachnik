import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture, readStoredBoard, EMPTY_SECTION_KEY } from './helpers/browser.mjs';

const tasks = [
  { id: 't1', title: 'Полить', trackId: 'A', status: 'Open', createdAt: '2026-10-22T00:00:00Z', tags: ['Сад'] },
  { id: 't2', title: 'Купить/молоко', trackId: 'A', status: 'Open', createdAt: '2026-10-22T00:00:00Z' },
];

const { setup } = createBrowserFixture({
  username: 'Transfer QA', readySelector: '[data-task-id]',
  tracks: [{ id: 'A', name: 'Огород' }],
  tasks,
});

const openUserMenu = async (page) => {
  await page.locator('.user-menu .main-header__icon-btn--avatar').click();
  await page.locator('.user-menu__popover').waitFor();
};

const downloadFragment = async (page, run) => {
  const downloadPromise = page.waitForEvent('download');
  await run();
  const download = await downloadPromise;
  const path = await download.path();
  const content = await import('node:fs/promises').then((fs) => fs.readFile(path, 'utf8'));
  return { name: download.suggestedFilename(), data: JSON.parse(content) };
};

test('пользовательское меню: переименованные пункты импорта и экспорта доски', async (t) => {
  const page = await setup(t);
  await openUserMenu(page);
  const labels = await page.locator('.user-menu__item-label').allTextContents();
  assert.ok(labels.includes('Экспортировать доску...'), 'экспорт переименован');
  assert.ok(labels.includes('Импортировать...'), 'импорт переименован');
  assert.ok(!labels.includes('Экспортировать...') && !labels.includes('Импортировать доску...'));
});

test('экспорт доски скачивает v4-снимок с фрагментом board', async (t) => {
  const page = await setup(t);
  await openUserMenu(page);
  const { name, data } = await downloadFragment(page,
    () => page.locator('.user-menu__item:has-text("Экспортировать доску...")').click());
  assert.equal(name, 'Thedachnik.json');
  assert.equal(data.fragment, 'board');
  assert.deepEqual(data.tracks.map((track) => track.name), ['Огород']);
  assert.deepEqual(data.tasks.map((task) => task.title), ['Полить', 'Купить/молоко']);
});

test('контекстное меню задачи: экспорт задачи скачивает фрагмент с именем из заголовка', async (t) => {
  const page = await setup(t);
  await page.locator('[data-task-id="t2"]').click({ button: 'right' });
  const menu = page.locator('.task-context-menu');
  await menu.waitFor();
  const labels = await menu.locator('.task-context-menu__item-label').allTextContents();
  assert.deepEqual(labels, [
    'Редактировать задачу', 'Экспортировать задачу...',
    'Вырезать задачу', 'Копировать', 'Вставить',
    'Дублировать',
    'Архивировать',
  ]);
  const { name, data } = await downloadFragment(page,
    () => menu.locator('button:has-text("Экспортировать задачу...")').click());
  assert.equal(name, 'Купить молоко.json', 'недопустимые символы заголовка заменяются');
  assert.equal(data.fragment, 'task');
  assert.deepEqual(data.tasks.map((task) => task.title), ['Купить/молоко']);
  assert.deepEqual(data.tracks.map((track) => track.id), ['A']);
  // В разрезе по типам буферных пунктов нет, экспорт задачи остаётся.
  await page.locator('.main-header__cut-set label:has-text("Типы")').click();
  await page.locator('[data-task-id="t2"]').click({ button: 'right' });
  const typeMenu = page.locator('.task-context-menu');
  await typeMenu.waitFor();
  const typeLabels = await typeMenu.locator('.task-context-menu__item-label').allTextContents();
  assert.ok(typeLabels.includes('Экспортировать задачу...'));
  assert.ok(!typeLabels.includes('Вырезать задачу'));
});

test('меню трека: экспорт колонки после дубля, скачивает трек с задачами', async (t) => {
  const page = await setup(t);
  await page.locator('[data-track-id="A"] .track-header__menu-btn').click();
  const menu = page.locator('.track-menu__popover');
  await menu.waitFor();
  const labels = await menu.locator('.track-menu__item-label').allTextContents();
  assert.deepEqual(labels, [
    'Добавить задачу', 'Правка задач', 'Перенести задачи',
    'Редактировать трек', 'Дублировать трек', 'Экспортировать колонку...',
    'Сортировать', 'Архивировать задачи', 'Архивировать трек',
  ]);
  const { name, data } = await downloadFragment(page,
    () => menu.locator('button:has-text("Экспортировать колонку...")').click());
  assert.equal(name, 'Огород.json');
  assert.equal(data.fragment, 'track');
  assert.deepEqual(data.tasks.map((task) => task.id), ['t1', 't2']);
  assert.deepEqual(data.tags.map((tag) => tag.name), ['Сад'], 'сущности ссылок задач в файле');
});

test('колонка «Без …»: экспорт скрыт у пустой, доступен с задачами', async (t) => {
  const page = await setup(t, { tasks: [tasks[0]] });
  await page.locator('.main-header__cut-set label:has-text("Теги")').click();
  const noneColumn = page.locator(`[data-section-id="${EMPTY_SECTION_KEY}"]`);
  await noneColumn.locator('.track__name').click({ button: 'right' });
  let labels = await page.locator('.track-context-menu .track-menu__item-label').allTextContents();
  assert.ok(!labels.includes('Экспортировать колонку...'), 'пустая колонка не экспортируется');
  await page.keyboard.press('Escape');
  // С безтеговой задачей пункт появляется и скачивает fragment none.
  await page.reload();
  const noneTasks = [tasks[0],
    { id: 't3', title: 'Отнести', trackId: 'A', status: 'Open', createdAt: '2026-10-22T00:00:00Z' }];
  await page.evaluate((value) => {
    const board = JSON.parse(localStorage.getItem('dk_board'));
    localStorage.setItem('dk_board', JSON.stringify({ ...board, tasks: value }));
  }, noneTasks);
  await page.reload();
  await page.locator('.main-header__cut-set label:has-text("Теги")').click();
  await page.locator(`[data-section-id="${EMPTY_SECTION_KEY}"] .track__name`).click({ button: 'right' });
  labels = await page.locator('.track-context-menu .track-menu__item-label').allTextContents();
  assert.deepEqual(labels, [
    'Добавить задачу', 'Правка задач', 'Перенести задачи', 'Экспортировать колонку...', 'Архивировать задачи',
  ]);
  const { data } = await downloadFragment(page,
    () => page.locator('.track-context-menu button:has-text("Экспортировать колонку...")').click());
  assert.equal(data.fragment, 'none');
  assert.deepEqual(data.tasks.map((task) => task.title), ['Отнести']);
});

test('импорт задачи: файл-фрагмент добавляет копию в трек по имени, undo откатывает', async (t) => {
  const page = await setup(t);
  const fragment = {
    version: 4, fragment: 'task',
    tracks: [{ id: 'X', name: 'Огород' }],
    tasks: [{ id: 'remote', title: 'Импортированная', description: '', status: 'Open',
      createdAt: '2026-10-30T00:00:00Z', trackId: 'X', tags: ['Дом'] }],
    tags: [{ name: 'Дом', color: 'blue' }], types: [], assignees: [],
  };
  await openUserMenu(page);
  await page.locator('.user-menu__file-input').setInputFiles({
    name: 'Импортированная.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(fragment)),
  });
  await page.locator('.toast', { hasText: 'Задача импортирована' }).waitFor();
  const board = await readStoredBoard(page);
  const imported = board.tasks.find((task) => task.title === 'Импортированная');
  assert.ok(imported);
  assert.equal(imported.trackId, 'A', 'трек матчится по имени');
  assert.deepEqual(imported.tags, ['Дом']);
  assert.notEqual(imported.id, 'remote', 'id задачи новый');
  assert.equal(board.tracks.length, 1, 'трек файла не создаётся');
  // Физический порядок: импорт — в начало колонки.
  const order = await page.locator('[data-track-id="A"] [data-task-id]').evaluateAll(
    (nodes) => nodes.map((node) => node.getAttribute('data-task-id')));
  assert.equal(order[0], imported.id);
  await page.keyboard.press('Control+z');
  const undone = await readStoredBoard(page);
  assert.equal(undone.tasks.some((task) => task.title === 'Импортированная'), false, 'undo откатывает импорт');
});

test('импорт пустой колонки тега создаёт сущность без задач', async (t) => {
  const page = await setup(t);
  const fragment = {
    version: 4, fragment: 'tag',
    tracks: [], tasks: [],
    tags: [{ name: 'Теплица', color: 'green' }], types: [], assignees: [],
  };
  await openUserMenu(page);
  await page.locator('.user-menu__file-input').setInputFiles({
    name: 'Теплица.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(fragment)),
  });
  await page.locator('.toast', { hasText: 'Колонка импортирована' }).waitFor();
  const board = await readStoredBoard(page);
  assert.ok(board.tags.some((tag) => tag.name === 'Теплица'), 'сущность пустой колонки создана');
  assert.equal(board.tags.find((tag) => tag.name === 'Теплица')?.color, 'green', 'оформление из файла');
});
