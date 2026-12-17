import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture, readStoredBoard, themeColor } from './helpers/browser.mjs';

const tasks = [
  { id: 't1', title: 'Полить', trackId: 'A', status: 'Open', createdAt: '2026-10-22T00:00:00Z' },
  { id: 't2', title: 'Вскопать', trackId: 'A', status: 'Open', createdAt: '2026-10-22T00:00:00Z' },
];

const { setup: createPage } = createBrowserFixture({
  username: 'Sep QA', readySelector: '[data-task-id]',
  tracks: [{ id: 'A', name: 'Огород' }],
  tasks,
});
async function setup(t, options = {}) {
  const page = await createPage(t, { settings: {}, ...options });
  page.setDefaultTimeout(10000);
  return page;
}

// Доска с линиями во всех разрезах: трек-линия, линии тега, типа и
// исполнителя. Импортируется файлом (версия 4 — полный снимок).
const seededBoard = {
  version: 4,
  tracks: [
    { id: 'A', name: 'Огород', color: 'green' },
    { id: 'S', name: '--', color: 'red', separator: true },
  ],
  tasks: [tasks[0]],
  tags: [{ id: 'tagS', name: '---', color: 'cyan', separator: true }],
  types: [{ id: 'typeS', name: '----', color: 'blue', separator: true }],
  assignees: [{ id: 'asS', name: '-----', color: 'pink', separator: true }],
};
async function importFile(page) {
  await page.locator('input.user-menu__file-input').setInputFiles({ name: 'board.json',
    mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(seededBoard)) });
  await page.locator('[data-task-id="t1"]').waitFor();
}

const line = (page, index = 0) => page.locator('[data-separator-id]').nth(index);
const newTrack = async (page, name) => {
  await page.locator('.track--new').click();
  const modal = page.locator('.modal-wrapper--open');
  await modal.waitFor();
  await modal.locator('.input--track').fill(name);
  await modal.locator('button[type="submit"]').click();
  await modal.waitFor({ state: 'detached' });
};
const dots = (page) => line(page).locator('.separator-menu__btn');

test('создание трека с дефис-именем даёт линию: тост, рендер, хранение флага', async (t) => {
  const page = await setup(t);
  await newTrack(page, '--');
  await page.locator('.toast', { hasText: 'Сепаратор создан' }).waitFor();
  await line(page).waitFor();
  const stored = await readStoredBoard(page);
  assert.equal(stored.tracks.find((track) => track.id !== 'A').separator, true);
  assert.equal(stored.tracks.find((track) => track.id !== 'A').name, '--');
  // Дизайн линии из макета: 48px колонка без черты; цвет — токен
  // --separator-line.
  assert.equal(await line(page).evaluate((node) => getComputedStyle(node).backgroundColor), await themeColor(page, '--separator-line'));
  assert.equal(await line(page).evaluate((node) => getComputedStyle(node).width), '48px');
  assert.equal(await line(page).locator('.track__separator-line').count(), 0);
});

test('меню линии: состав, удаление, тост и undo', async (t) => {
  const page = await setup(t);
  await newTrack(page, '--');
  await line(page).waitFor();
  // Точки появляются по ховеру линии; клик по ним открывает попап.
  await line(page).hover();
  await dots(page).click();
  const popover = page.locator('.track-menu__popover');
  await popover.waitFor();
  assert.deepEqual(await popover.locator('.track-menu__item-label').allTextContents(),
    ['Редактировать', 'Дублировать', 'Удалить']);
  // Пока меню открыто, точки остаются видимыми без ховера.
  await page.mouse.move(8, 8);
  await page.waitForTimeout(350);
  assert.equal(await dots(page).evaluate((node) => getComputedStyle(node).opacity), '1');
  await popover.locator('button:has-text("Удалить")').click();
  await page.locator('.toast', { hasText: 'Сепаратор удалён' }).waitFor();
  await line(page).waitFor({ state: 'detached' });
  await page.keyboard.press('Control+z');
  await line(page).waitFor();
  assert.equal((await readStoredBoard(page)).tracks.length, 2);
});

test('ПКМ по линии открывает меню у курсора, клик по линии открывает модалку', async (t) => {
  const page = await setup(t);
  await newTrack(page, '--');
  await line(page).waitFor();
  await line(page).click({ button: 'right' });
  const context = page.locator('.track-context-menu');
  await context.waitFor();
  assert.deepEqual(await context.locator('.track-menu__item-label').allTextContents(),
    ['Редактировать', 'Дублировать', 'Удалить']);
  await page.keyboard.press('Escape');
  await context.waitFor({ state: 'detached' });
  // Клик по линии открывает модалку правки трека.
  await line(page).click();
  const modal = page.locator('.modal-wrapper--open');
  await modal.waitFor();
  assert.equal(await modal.locator('.modal__title').textContent(), 'Редактировать трек');
  // У линии в футере trash удаляет сепаратор.
  assert.equal(await modal.locator('.modal-footer__delete').getAttribute('title'), 'Удалить');
  await modal.locator('.modal-footer__delete').click();
  await modal.waitFor({ state: 'detached' });
  await page.locator('.toast', { hasText: 'Сепаратор удалён' }).waitFor();
  await line(page).waitFor({ state: 'detached' });
});

test('переименование линии в обычное имя возвращает колонку', async (t) => {
  const page = await setup(t);
  await newTrack(page, '--');
  await line(page).waitFor();
  await line(page).click();
  const modal = page.locator('.modal-wrapper--open');
  await modal.waitFor();
  await modal.locator('.input--track').fill('Колонка');
  await modal.locator('button[type="submit"]').click();
  await modal.waitFor({ state: 'detached' });
  await page.locator('[data-separator-id]').waitFor({ state: 'detached' });
  const stored = await readStoredBoard(page);
  const track = stored.tracks.find((item) => item.id !== 'A');
  assert.equal(track.name, 'Колонка');
  assert.equal(track.separator, undefined, 'флаг снят — колонка вернулась');
});

test('дубль линии: альт-драг копирует линию, суффикса нет, у копии те же дефисы', async (t) => {
  const page = await setup(t);
  await newTrack(page, '--');
  await line(page).waitFor();
  // Граб из любой точки линии: pointerdown в теле колонки, ниже шапки —
  // в стороне от кнопки-троеточия (граб по всей колонке, не по шапке).
  const body = await line(page).boundingBox();
  await page.keyboard.down('Alt');
  await page.mouse.move(body.x + body.width / 2, body.y + body.height / 2 + 300);
  await page.mouse.down();
  await page.mouse.move(body.x + body.width / 2 + 200, body.y + body.height / 2 + 300);
  await page.locator('.drag-ghost').waitFor();
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await page.locator('.drag-ghost').waitFor({ state: 'detached' });
  await page.locator('.toast', { hasText: 'Сепаратор продублирован' }).waitFor();
  const stored = await readStoredBoard(page);
  const dashes = stored.tracks.filter((track) => track.id !== 'A');
  assert.equal(dashes.length, 2, 'копия линии появилась');
  assert.deepEqual(dashes.map((track) => track.name), ['--', '--'], 'имя без суффикса');
  assert.deepEqual(dashes.map((track) => track.separator), [true, true], 'копия — линия');
});

test('дроп задачи на линию — no-op: карточка остаётся в своём треке', async (t) => {
  const page = await setup(t);
  await newTrack(page, '--');
  await line(page).waitFor();
  const card = await page.locator('[data-task-id="t1"]').boundingBox();
  const target = await line(page).boundingBox();
  await page.mouse.move(card.x + card.width / 2, card.y + 10);
  await page.mouse.down();
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2);
  await page.locator('.drag-ghost').waitFor();
  await page.mouse.up();
  await page.locator('.drag-ghost').waitFor({ state: 'detached' });
  const stored = await readStoredBoard(page);
  assert.equal(stored.tasks.find((task) => task.id === 't1').trackId, 'A', 'задача не сместилась');
  assert.equal(stored.tasks.length, 2, 'без объединения и дубля');
});

test('пустой режим не скрывает линии ни в одном разрезе', async (t) => {
  const page = await setup(t, { settings: { dk_show_empty_cut_sections: false } });
  await importFile(page);
  // Линии — колонки своего разреза и не скрываются настройкой показа
  // пустых колонок: во всех разрезах они остаются.
  assert.equal(await page.locator('[data-separator-id]').count(), 1, 'track');
  for (const cut of ['tag', 'type', 'assignee']) {
    await page.locator(`.segmented-control__option:has(input[value="${cut}"])`).click();
    assert.equal(await page.locator('[data-separator-id]').count(), 1, cut);
  }
});

test('настройка «Показывать сепараторы» отключает рендер линий', async (t) => {
  const page = await setup(t, { settings: { dk_show_separators: false } });
  await importFile(page);
  assert.equal(await page.locator('[data-separator-id]').count(), 0, 'track');
  for (const cut of ['tag', 'type', 'assignee']) {
    await page.locator(`.segmented-control__option:has(input[value="${cut}"])`).click();
    assert.equal(await page.locator('[data-separator-id]').count(), 0, cut);
  }
});

test('линии не отдаются в дроп-даунах трека, типа и исполнителя', async (t) => {
  const page = await setup(t);
  await importFile(page);
  await page.locator('[data-task-id="t1"]').locator('.task__title').click();
  const modal = page.locator('.modal-wrapper--open');
  await modal.waitFor();
  // Дроп-даун трека: опция-линия не появляется.
  await modal.locator('.task-track__trigger').click();
  assert.equal(await modal.locator('.task-track__option', { hasText: '--' }).count(), 0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  // Дроп-даун типа: опция-линия не появляется.
  await modal.locator('.task-type__trigger').click();
  assert.equal(await modal.locator('.task-type__option', { hasText: '----' }).count(), 0);
  await page.keyboard.press('Escape');
  // Дроп-даун исполнителя: опция-линия не появляется.
  await modal.locator('.assignee-select__trigger').click();
  assert.equal(await modal.locator('.assignee-select__option-name', { hasText: '-----' }).count(), 0);
});

test('линии рендерятся во всех разрезах: трек, тег, тип, исполнитель', async (t) => {
  const page = await setup(t);
  await importFile(page);
  // Линии — колонки своего разреза: каждая сущность-линия рендерится во
  // всех разрезах на доске (в макете раньше тип и исполнитель линий не
  // отдавали — теперь отдают, как треки и теги).
  assert.equal(await page.locator('[data-separator-id]').count(), 1, 'track');
  await page.locator(`.segmented-control__option:has(input[value="tag"])`).click();
  assert.equal(await page.locator('[data-separator-id]').count(), 1, 'tag');
  await page.locator(`.segmented-control__option:has(input[value="type"])`).click();
  assert.equal(await page.locator('[data-separator-id]').count(), 1, 'type');
  await page.locator(`.segmented-control__option:has(input[value="assignee"])`).click();
  assert.equal(await page.locator('[data-separator-id]').count(), 1, 'assignee');
});
