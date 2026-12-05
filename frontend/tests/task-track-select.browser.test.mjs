import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture, readStoredBoard } from './helpers/browser.mjs';

const tracks = [
  { id: 'A', name: 'Альфа' },
  { id: 'B', name: 'Бета' },
  { id: 'C', name: 'Гамма', completeOnMove: true },
];

function task(id, trackId, fields = {}) {
  return { id, title: id, trackId, description: '', status: 'Open', createdAt: '2026-10-22T00:00:00Z', ...fields };
}

const { setup } = createBrowserFixture({
  tasks: [task('a', 'A'), task('b', 'B')],
  tracks,
  readySelector: '[data-task-id]',
});

async function order(page, trackId) {
  return page.locator(`[data-track-id="${trackId}"] [data-task-id]`).evaluateAll((els) => els.map((el) => el.dataset.taskId));
}

async function taskOf(page, id) {
  const board = await readStoredBoard(page);
  return board.tasks.find((item) => item.id === id);
}

async function openEdit(page, id) {
  await page.locator(`[data-task-id="${id}"] .task__title`).click();
  await page.locator('.modal-wrapper--open .task-track__trigger').waitFor();
}

async function selectTrack(page, name) {
  await page.locator('.task-track__trigger').click();
  await page.locator('.task-track__option', { hasText: name }).click();
}

async function save(page) {
  await page.locator('.task-modal button[type="submit"]').click();
  await page.locator('.modal-wrapper--open').waitFor({ state: 'hidden' });
}

for (const theme of ['light', 'dark']) {
  test(`смена трека из правки ставит задачу в начало целевой колонки: ${theme}`, async (t) => {
    const page = await setup(t, { theme });
    await openEdit(page, 'a');
    assert.equal(await page.locator('.task-track__trigger-label').textContent(), 'Альфа');
    await selectTrack(page, 'Бета');
    await save(page);
    assert.deepEqual(await order(page, 'B'), ['a', 'b']);
    assert.deepEqual(await order(page, 'A'), []);
    await page.keyboard.press('Control+z');
    assert.deepEqual(await order(page, 'A'), ['a']);
    assert.deepEqual(await order(page, 'B'), ['b']);
  });
}

test('опции селекта — только неархивные треки в порядке ленты', async (t) => {
  const page = await setup(t, { tracks: [...tracks, { id: 'D', name: 'Дельта', archived: true }] });
  await page.locator('[data-track-id="A"] .track-header__menu-btn').click();
  await page.locator('.track-menu__item:has-text("Добавить задачу")').click();
  await page.locator('.modal-wrapper--open .task-track__trigger').waitFor();
  assert.equal(await page.locator('.task-track__trigger-label').textContent(), 'Альфа');
  assert.equal(await page.locator('.task-track__trigger-icon--placeholder').count(), 1, 'у трека без иконки в триггере рендерится плейсхолдер');
  await page.locator('.task-track__trigger').click();
  assert.deepEqual(await page.locator('.task-track__option-label').allTextContents(), ['Альфа', 'Бета', 'Гамма']);
  assert.equal(await page.locator('.task-track__option-icon svg').count(), 0, 'в дропдауне у треков без иконки остаются пустые слоты');
  await page.keyboard.press('Escape');
  await page.locator('.task-track__list').waitFor({ state: 'detached' });
  assert.equal(await page.locator('.modal-wrapper--open').count(), 1, 'Escape закрывает список, а не модалку');
});

test('смена трека из правки в трек с автозавершением закрывает задачу одной undo-точкой', async (t) => {
  const page = await setup(t);
  await openEdit(page, 'a');
  await selectTrack(page, 'Гамма');
  await save(page);
  assert.deepEqual(await order(page, 'C'), ['a']);
  assert.equal((await taskOf(page, 'a')).status, 'Closed');
  await page.keyboard.press('Control+z');
  assert.deepEqual(await order(page, 'A'), ['a']);
  assert.equal((await taskOf(page, 'a')).status, 'Open');
});

test('создание из меню трека предвыбирает этот трек сильнее чернового', async (t) => {
  const page = await setup(t, { settings: { dk_save_task_draft_on_close: true } });
  await page.keyboard.press('Shift+n');
  await page.locator('.modal-wrapper--open .task-track__trigger').waitFor();
  await selectTrack(page, 'Бета');
  await page.locator('.input--title').fill('Черновая');
  await page.locator('.modal-wrapper--open .modal__close').click();
  await page.locator('.modal-wrapper--open').waitFor({ state: 'hidden' });
  await page.keyboard.press('Shift+n');
  await page.locator('.modal-wrapper--open .task-track__trigger').waitFor();
  assert.equal(await page.locator('.task-track__trigger-label').textContent(), 'Бета', 'черновой трек восстанавливается');
  await page.locator('.modal-wrapper--open .modal__close').click();
  await page.locator('.modal-wrapper--open').waitFor({ state: 'hidden' });
  await page.locator('[data-track-id="A"] .track-header__menu-btn').click();
  await page.locator('.track-menu__item:has-text("Добавить задачу")').click();
  await page.locator('.modal-wrapper--open .task-track__trigger').waitFor();
  assert.equal(await page.locator('.task-track__trigger-label').textContent(), 'Альфа', 'цель из меню трека сильнее черновика');
  assert.equal(await page.locator('.input--title').inputValue(), 'Черновая');
  await save(page);
  const board = await readStoredBoard(page);
  const fresh = board.tasks.find((item) => item.title === 'Черновая');
  assert.equal(fresh.trackId, 'A');
  assert.deepEqual(await order(page, 'A'), [fresh.id, 'a']);
});

test('создание задачи в треке с автозавершением оставляет её открытой', async (t) => {
  const page = await setup(t);
  await page.locator('[data-track-id="C"] .track-header__menu-btn').click();
  await page.locator('.track-menu__item:has-text("Добавить задачу")').click();
  await page.locator('.modal-wrapper--open .task-track__trigger').waitFor();
  assert.equal(await page.locator('.task-track__trigger-label').textContent(), 'Гамма');
  await page.locator('.input--title').fill('Свежая');
  await save(page);
  const fresh = (await readStoredBoard(page)).tasks.find((item) => item.title === 'Свежая');
  assert.equal(fresh.status, 'Open');
  assert.equal(fresh.trackId, 'C');
});
