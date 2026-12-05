import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture, readStoredBoard, writeStoredBoard, readStoredCut, sectionSelector, tagSectionKey, storedAssigneeNames, runTaskEdit } from './helpers/browser.mjs';

function task(id, fields = {}) {
  return { id, title: id, trackId: 'A', description: '', status: 'Open', createdAt: '2026-10-22T00:00:00Z', ...fields };
}

const cutTasks = [
  task('multi', { assignees: ['Ася', 'Влад'] }),
  task('single', { assignees: ['Оля'] }),
  task('none', {}),
];

const tagTasks = [
  task('a', { tags: ['Релиз', 'дизайн'] }),
  task('b', { tags: ['релиз'] }),
  task('c', {}),
];

const { setup } = createBrowserFixture({
  tasks: cutTasks, username: 'Cuts QA', storage: 'legacy', readySelector: '[data-task-id]',
  tracks: [{ id: 'A', name: 'A', color: 'blue' }, { id: 'B', name: 'B', color: 'violet' }],
});

async function switchCut(page, label) {
  await page.locator(`.main-header__cut-set label:has-text("${label}")`).click();
}

async function sectionOrder(page, key) {
  return page.locator(`${await sectionSelector(page, key)} [data-task-id]`).evaluateAll((els) => els.map((el) => el.dataset.taskId));
}

async function stored(page, id) {
  return (await readStoredBoard(page)).tasks.find((task) => task.id === id);
}

async function dragToSection(page, id, sourceKey, targetKey) {
  const title = page.locator(`${await sectionSelector(page, sourceKey)} [data-task-id="${id}"] .task__title`);
  await title.hover(); // Playwright ждёт, пока закончатся сдвиги карточек.
  const source = await title.boundingBox();
  const target = page.locator(await sectionSelector(page, targetKey));
  const box = await target.boundingBox();
  const remaining = target.locator(`[data-task-id]:not([data-task-id="${id}"])`);
  let y;
  if (await remaining.count()) {
    const last = await remaining.last().boundingBox();
    y = Math.min(last.y + last.height + 40, box.y + box.height - 70);
  } else {
    const header = await target.locator('.track__header').boundingBox();
    y = header.y + header.height + 60;
  }
  const x = source.x + Math.min(70, source.width / 2);
  const startY = source.y + source.height / 2;
  await page.mouse.move(x, startY);
  await page.mouse.down();
  await page.mouse.move(x + 10, startY);
  await page.mouse.move(box.x + box.width / 2, y, { steps: 10 });
  await page.mouse.move(box.x + box.width / 2, y + 1);
  await page.locator('.drag-ghost').waitFor();
  await page.mouse.up();
  await page.locator('.drag-ghost').waitFor({ state: 'detached' });
  assert.equal(await page.locator('.modal-wrapper--open').count(), 0, 'драг не открывает задачу');
}

test('дубли выводятся в каждой секции, перенос меняет значение поля без trackId', async (t) => {
  const page = await setup(t);
  await switchCut(page, 'Исполнители');
  await page.locator('[data-section-id]').first().waitFor();
  assert.deepEqual(await sectionOrder(page, 'none'), ['none']);
  assert.deepEqual(await sectionOrder(page, 'Ася'), ['multi']);
  assert.deepEqual(await sectionOrder(page, 'Влад'), ['multi']);
  assert.deepEqual(await sectionOrder(page, 'Оля'), ['single']);
  assert.deepEqual(await sectionOrder(page, 'Дима'), []);

  await dragToSection(page, 'multi', 'Ася', 'Оля');
  assert.deepEqual(await sectionOrder(page, 'Ася'), [], 'инстанс источника исчезает');
  assert.deepEqual(await sectionOrder(page, 'Влад'), ['multi'], 'дубль живёт как одна задача');
  const data = await stored(page, 'multi');
  assert.deepEqual(await storedAssigneeNames(page, 'multi'), ['Влад', 'Оля']);
  assert.equal(data.trackId, 'A', 'trackId не трогается');

  await page.keyboard.press('Control+KeyZ');
  assert.deepEqual(await sectionOrder(page, 'Ася'), ['multi']);
  assert.deepEqual(await storedAssigneeNames(page, 'multi'), ['Ася', 'Влад']);
});

test('бросок на прежнюю позицию в своей секции не создаёт undo-точку', async (t) => {
  const page = await setup(t);
  await switchCut(page, 'Исполнители');
  await page.locator('[data-section-id]').first().waitFor();

  await dragToSection(page, 'multi', 'Ася', 'Ася');
  await dragToSection(page, 'single', 'Оля', 'Ася'); // Реальное изменение.
  await page.keyboard.press('Control+KeyZ');
  assert.deepEqual(await storedAssigneeNames(page, 'single'), ['Оля'], 'undo откатывает реальное изменение, а не no-op');
  assert.deepEqual(await storedAssigneeNames(page, 'multi'), ['Ася', 'Влад']);
});

test('бросок на «Без …»: единственное значение чистит поле целиком', async (t) => {
  const page = await setup(t);
  await switchCut(page, 'Исполнители');
  await page.locator('[data-section-id]').first().waitFor();

  await dragToSection(page, 'single', 'Оля', 'none');
  assert.equal(await storedAssigneeNames(page, 'single'), undefined);
  assert.deepEqual(await sectionOrder(page, 'none'), ['none', 'single']);

  await dragToSection(page, 'multi', 'Влад', 'none');
  assert.deepEqual(await storedAssigneeNames(page, 'multi'), ['Ася'], 'при нескольких значениях удаляется только инстанс');
  assert.deepEqual(await sectionOrder(page, 'none'), ['none', 'single']);
});

test('бросок на секцию, где задача уже есть, только удаляет значение источника', async (t) => {
  const page = await setup(t);
  await switchCut(page, 'Исполнители');
  await page.locator('[data-section-id]').first().waitFor();

  await dragToSection(page, 'multi', 'Ася', 'Влад');
  assert.deepEqual(await storedAssigneeNames(page, 'multi'), ['Влад']);
  assert.deepEqual(await sectionOrder(page, 'Влад'), ['multi'], 'оставшийся инстанс не двигается');

  await page.keyboard.press('Control+KeyZ');
  assert.deepEqual(await storedAssigneeNames(page, 'multi'), ['Ася', 'Влад']);
});

test('чипы применяют разрез сразу, персистятся и не создают undo; Shift+C циклит разрезы', async (t) => {
  const page = await setup(t);
  await switchCut(page, 'Исполнители');
  assert.equal(await readStoredCut(page), 'assignee');
  assert.ok(await page.locator('[data-section-id="assignee:asya"]').count());

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('[data-section-id]').first().waitFor();

  await page.keyboard.press('Shift+KeyC');
  // Цикл следует порядку чипов (треки → теги → типы → исполнители):
  // из «Исполнителей» возвращаемся к «Трекам».
  assert.equal(await readStoredCut(page), 'track');
  await page.locator('[data-track-id="A"] [data-task-id]').first().waitFor();
  await page.keyboard.press('Shift+KeyC');
  assert.equal(await readStoredCut(page), 'tag');
  await page.locator('[data-section-id]').first().waitFor();
  await page.keyboard.press('Shift+KeyC');
  // Разрез по типам: «Без типа» — постоянная первая секция (тип опционален).
  await page.locator('[data-section-id="empty:"]').waitFor();
  assert.equal(await readStoredCut(page), 'type');
});

test('разрез по тегам: склейка по регистру, «Без тегов» всегда первая', async (t) => {
  const page = await setup(t, { tasks: tagTasks });
  await switchCut(page, 'Теги');
  await page.locator('[data-section-id]').first().waitFor();
  assert.deepEqual(await sectionOrder(page, 'none'), ['c']);
  assert.deepEqual(await sectionOrder(page, 'дизайн'), ['a']);
  assert.deepEqual(await sectionOrder(page, 'релиз'), ['a', 'b'], 'Релиз и релиз — одна секция');
  const titles = await page.locator(`[data-section-id="${tagSectionKey('релиз')}"] .track__name`).allTextContents();
  assert.deepEqual(titles, ['Релиз'], 'в шапке первое встреченное написание');
});

test('выключенный свитч хоткеев глушит Shift+C', async (t) => {
  const page = await setup(t, { settings: { dk_hotkeys_enabled: false } });
  await page.keyboard.press('Shift+KeyC');
  assert.equal(await readStoredCut(page), null);
  await page.locator('[data-track-id="A"] [data-task-id]').first().waitFor();
});

async function cmdDragToSection(page, id, sourceKey, targetKey, { expectPill = true, pillText } = {}) {
  const title = page.locator(`${await sectionSelector(page, sourceKey)} [data-task-id="${id}"] .task__title`);
  await title.hover();
  const source = await title.boundingBox();
  const target = page.locator(await sectionSelector(page, targetKey));
  const box = await target.boundingBox();
  const header = await target.locator('.track__header').boundingBox();
  const y = Math.min(header.y + header.height + 60, box.y + box.height - 70);
  const x = source.x + Math.min(70, source.width / 2);
  const startY = source.y + source.height / 2;
  await page.keyboard.down('Meta');
  await page.mouse.move(x, startY);
  await page.mouse.down();
  await page.mouse.move(x + 10, startY);
  await page.mouse.move(box.x + box.width / 2, y, { steps: 10 });
  await page.mouse.move(box.x + box.width / 2, y + 1);
  await page.locator('.drag-ghost').waitFor();
  if (expectPill) {
    const pill = page.locator('.drag-ghost__merge-label');
    await pill.waitFor();
    if (pillText) assert.equal((await pill.allTextContents())[0], pillText);
  } else {
    assert.equal(await page.locator('.drag-ghost__merge-label').count(), 0, 'пилюля скрыта');
  }
  await page.mouse.up();
  await page.keyboard.up('Meta');
  await page.locator('.drag-ghost').waitFor({ state: 'detached' });
  assert.equal(await page.locator('.drag-ghost__merge-label').count(), 0, 'пилюля исчезает после броска');
  assert.equal(await page.locator('.modal-wrapper--open').count(), 0, 'драг не открывает задачу');
}

test('команд-драг в разрезе исполнителей: пилюля «Добавить исполнителя», значение добавляется, порядок не меняется', async (t) => {
  const page = await setup(t);
  await switchCut(page, 'Исполнители');
  await page.locator('[data-section-id]').first().waitFor();

  await cmdDragToSection(page, 'single', 'Оля', 'Дима', { pillText: 'Добавить исполнителя: Дима' });
  assert.deepEqual(await storedAssigneeNames(page, 'single'), ['Оля', 'Дима'], 'существующее значение сохранено, цель добавлена');
  assert.deepEqual(await sectionOrder(page, 'Оля'), ['single'], 'задача остаётся в своей секции');
  assert.deepEqual(await sectionOrder(page, 'Дима'), ['single'], 'и появляется в секции цели');
  assert.deepEqual(await sectionOrder(page, 'none'), ['none'], 'физического переноса нет');

  await page.keyboard.press('Control+KeyZ');
  assert.deepEqual(await storedAssigneeNames(page, 'single'), ['Оля'], 'undo откатывает добавление');
});

test('команд-драг над «Без …»: пилюля скрыта, бросок — no-op', async (t) => {
  const page = await setup(t);
  await switchCut(page, 'Исполнители');
  await page.locator('[data-section-id]').first().waitFor();

  await cmdDragToSection(page, 'single', 'Оля', 'none', { expectPill: false });
  assert.deepEqual(await storedAssigneeNames(page, 'single'), ['Оля'], 'поле не меняется');
});

test('команд-драг значения, которое уже есть, — no-op без undo-точки', async (t) => {
  const page = await setup(t);
  await switchCut(page, 'Исполнители');
  await page.locator('[data-section-id]').first().waitFor();

  await cmdDragToSection(page, 'multi', 'Ася', 'Ася', {});
  assert.deepEqual(await storedAssigneeNames(page, 'multi'), ['Ася', 'Влад'], 'поле не меняется');

  await cmdDragToSection(page, 'single', 'Оля', 'Ася', {}); // Реальное добавление.
  await page.keyboard.press('Control+KeyZ');
  assert.deepEqual(await storedAssigneeNames(page, 'single'), ['Оля'], 'undo откатывает реальное добавление, а не предшествующий no-op');
});

test('команд-драг в разрезе тегов: пилюля «Добавить тэг», каноническое написание', async (t) => {
  const page = await setup(t, { tasks: tagTasks });
  await switchCut(page, 'Теги');
  await page.locator('[data-section-id]').first().waitFor();

  await cmdDragToSection(page, 'c', 'none', 'релиз', { pillText: 'Добавить тэг: Релиз' });
  assert.deepEqual((await stored(page, 'c')).tags, ['Релиз'], 'каноническое написание секции');
  assert.deepEqual(await sectionOrder(page, 'none'), [], 'у задачи появился тэг — из «Без тегов» она уходит');
  assert.deepEqual(await sectionOrder(page, 'релиз'), ['a', 'b', 'c'], 'порядок в секции производный');
});

test('выключенный свитч «Добавлять с зажатым командом»: команд-драг переносит как обычный', async (t) => {
  const page = await setup(t, { settings: { dk_cmd_add_enabled: false } });
  await switchCut(page, 'Исполнители');
  await page.locator('[data-section-id]').first().waitFor();

  await cmdDragToSection(page, 'single', 'Оля', 'Дима', { expectPill: false });
  const data = await stored(page, 'single');
  assert.deepEqual(await storedAssigneeNames(page, 'single'), ['Дима'], 'обычная смена значения: источник удалён');
  assert.deepEqual(await sectionOrder(page, 'Оля'), [], 'физический перенос случился');
});

const tintTasks = [
  task('a1', { assignees: ['Ася'], title: 'первая' }),
  task('a2', { assignees: ['Ася'], title: 'вторая' }),
  task('v1', { assignees: ['Влад'] }),
  task('o1', { assignees: ['Оля'] }),
  task('d1', { assignees: ['Дима'] }),
];

test('секции исполнителей окрашены оттенками треков: Ася розовый, Влад красный, Оля голубой, Дима зелёный', async (t) => {
  const page = await setup(t, { tasks: tintTasks });
  await switchCut(page, 'Исполнители');
  await page.locator('[data-section-id]').first().waitFor();
  const classOf = async (key) => page.locator(await sectionSelector(page, key)).getAttribute('class');
  assert.ok((await classOf('Ася')).includes('track--color-pink'), 'Ася — розовый');
  assert.ok((await classOf('Влад')).includes('track--color-red'), 'Влад — красный');
  assert.ok((await classOf('Оля')).includes('track--color-cyan'), 'Оля — голубой');
  assert.ok((await classOf('Дима')).includes('track--color-green'), 'Дима — зелёный');
  assert.equal((await classOf('none')).includes('track--color-'), false, '«Без исполнителя» без оттенка');
});

async function createFromSection(page, sectionKey, title) {
  const column = page.locator(await sectionSelector(page, sectionKey));
  await column.hover();
  await column.locator('.track__add-task').click();
  const modal = page.locator('.modal-wrapper--open');
  await modal.waitFor();
  await modal.locator('textarea').first().fill(title);
  await modal.locator('button[type="submit"]').click();
  await modal.waitFor({ state: 'detached' });
  return (await readStoredBoard(page)).tasks.find((task) => task.title === title);
}

test('создание из секции предустанавливает исполнителя и кладёт задачу в первый трек', async (t) => {
  const page = await setup(t, { tasks: tintTasks });
  await switchCut(page, 'Исполнители');
  await page.locator('[data-section-id]').first().waitFor();

  await page.locator('[data-section-id="assignee:olya"]').hover();
  await page.locator('[data-section-id="assignee:olya"] .track__add-task').click();
  const modal = page.locator('.modal-wrapper--open');
  await modal.waitFor();
  const label = (await modal.locator('.assignee-select__label').allTextContents()).join('');
  assert.ok(label.includes('Оля'), 'исполнитель секции предустановлен в модалке');
  await modal.locator('textarea').first().fill('от Оли');
  await modal.locator('button[type="submit"]').click();
  await modal.waitFor({ state: 'detached' });
  const created = (await readStoredBoard(page)).tasks.find((task) => task.title === 'от Оли');
  assert.deepEqual(await storedAssigneeNames(page, created.id), ['Оля']);
  assert.equal(created.trackId, 'A', 'трек-приёмник — первый активный трек');
});

test('создание из секции тегов предустанавливает каноническое написание тэга', async (t) => {
  const page = await setup(t, { tasks: tagTasks });
  await switchCut(page, 'Теги');
  await page.locator('[data-section-id]').first().waitFor();

  await page.locator(`[data-section-id="${tagSectionKey('релиз')}"]`).hover();
  await page.locator(`[data-section-id="${tagSectionKey('релиз')}"] .track__add-task`).click();
  const modal = page.locator('.modal-wrapper--open');
  await modal.waitFor();
  assert.equal(await modal.locator('.tag-input__chip').count(), 1, 'тэг секции предустановлен в модалке');
  await modal.locator('button[type="submit"]').click();
  await modal.waitFor({ state: 'detached' });
  const list = (await readStoredBoard(page)).tasks;
  const created = list.find((x) => x.title !== 'a' && x.title !== 'b' && x.title !== 'c');
  assert.deepEqual(created.tags, ['Релиз'], 'каноническое написание из заголовка секции');
});

test('меню шапки секции исполнителя — зеркало трекового: буфер, правка, дубль, архив', async (t) => {
  const page = await setup(t, { tasks: tintTasks });
  await switchCut(page, 'Исполнители');
  await page.locator('[data-section-id]').first().waitFor();

  // Ховер открывает меню сущности: у секции с двумя задачами есть сортировка.
  await page.locator('[data-section-id="assignee:asya"] .track-header__menu-btn').hover();
  const popover = page.locator('[data-section-id="assignee:asya"] .track-menu__popover');
  await popover.waitFor();
  const labels = await popover.locator('.track-menu__item-label').allTextContents();
  assert.deepEqual(labels, [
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
  ], 'пункты меню секции-сущности');
  // Буфер пуст — вставка в каскаде «Правка задач» задизейблена.
  await popover.locator('.track-menu__item:has-text("Правка задач")').hover();
  const editFlyout = page.locator('.track-edit-menu');
  await editFlyout.waitFor();
  assert.equal(await editFlyout.locator('.track-menu__item:has-text("Вставить")').isDisabled(), true, 'вставка без буфера задизейблена');
  await page.keyboard.press('Escape');

  // ПКМ по шапке секции открывает то же меню около курсора.
  await page.locator('[data-section-id="assignee:vlad"] .track__name').click({ button: 'right' });
  const ctx = page.locator('.track-context-menu');
  await ctx.waitFor();
  const ctxLabels = await ctx.locator('.track-menu__item-label').allTextContents();
  assert.deepEqual(ctxLabels, [
    'Добавить задачу',
    'Правка задач',
    'Перенести задачи',
    'Снять исполнителя',
    'Редактировать',
    'Дублировать',
    'Экспортировать колонку...',
    'Архивировать задачи',
    'Архивировать исполнителя',
  ], 'у секции с одной задачей сортировки нет');
  await page.keyboard.press('Escape');
});

test('пустая доска: панели разрезов и выборок прозрачны, появляются вместе по первой задаче, а не по первому треку', async (t) => {
  const page = await setup(t, {
  selections: [], tracks: [], tasks: [], readySelector: '.main-header' });
  await page.waitForTimeout(400);
  assert.equal(await page.locator('.main-header__cut-set--empty').count(), 1, 'на пустой доске панелька разрезов прозрачна');
  assert.equal(await page.locator('.main-header__cut-row--empty').count(), 1, 'на пустой доске панель выборок прозрачна');

  // Трек без задач не показывает ни одну из панелей.
  await writeStoredBoard(page, { tracks: [{ id: 'A', name: 'A', color: 'blue' }] });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('[data-track-id="A"]').waitFor();
  await page.waitForTimeout(400);
  assert.equal(await page.locator('.main-header__cut-set--empty').count(), 1, 'появление трека панельку разрезов не показывает');
  assert.equal(await page.locator('.main-header__cut-row--empty').count(), 1, 'появление трека панель выборок не показывает');

  // Первая задача — обе панели выводятся из прозрачности.
  await writeStoredBoard(page, { tracks: [{ id: 'A', name: 'A', color: 'blue' }], tasks: [task('first')] });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('[data-task-id="first"]').waitFor();
  await page.waitForTimeout(400);
  assert.equal(await page.locator('.main-header__cut-set--empty').count(), 0, 'после первой задачи панелька разрезов кликабельна');
  assert.equal(await page.locator('.main-header__cut-row--empty').count(), 0, 'после первой задачи панель выборок видна');
});

test('сортировка мягкая: применяется один раз, после неё свободный перенос работает и переживает перезагрузку', async (t) => {
  const page = await setup(t, {
    tasks: [
      task('z', { title: 'зета' }),
      task('a', { title: 'альфа' }),
      task('m', { title: 'медиум' }),
    ],
  });
  await page.locator('[data-track-id="A"] [data-task-id]').first().waitFor();
  const order = () => page.locator('[data-track-id="A"] [data-task-id]').evaluateAll((els) => els.map((el) => el.dataset.taskId));

  await page.locator('[data-track-id="A"] .track-header__menu-btn').click();
  await page.locator('.track-menu__popover').waitFor();
  await page.locator('.track-menu__item:has-text("Сортировать")').click();
  await page.locator('.track-sort-menu').waitFor();
  await page.locator('.track-sort-menu .track-menu__item:has-text("По алфавиту")').click();
  await page.waitForTimeout(200);
  assert.deepEqual(await order(), ['a', 'z', 'm'], 'сортировка применилась');

  // Свободный перенос после сортировки: зета в конец.
  const src = page.locator('[data-track-id="A"] [data-task-id="z"] .task__title');
  await src.hover();
  const s = await src.boundingBox();
  await page.mouse.move(s.x + 20, s.y + s.height / 2);
  await page.mouse.down();
  await page.mouse.move(s.x + 30, s.y + s.height / 2);
  const col = await page.locator('[data-track-id="A"]').boundingBox();
  await page.mouse.move(col.x + col.width / 2, col.y + col.height - 80, { steps: 8 });
  await page.mouse.move(col.x + col.width / 2, col.y + col.height - 79);
  await page.waitForTimeout(150);
  await page.mouse.up();
  await page.waitForTimeout(300);
  assert.deepEqual(await order(), ['a', 'm', 'z'], 'после сортировки задачи двигаются в любом порядке');

  // Порядок переживает перезагрузку.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('[data-track-id="A"] [data-task-id]').first().waitFor();
  assert.deepEqual(await order(), ['a', 'm', 'z'], 'перенесённый порядок сохранён');
});

const excludeTasks = [
  task('e1', { trackId: 'A', assignees: ['Ася'], tags: ['Релиз'], title: 'из A' }),
  task('e2', { trackId: 'B', assignees: ['Оля'], title: 'из B' }),
];

// Тумблер «Исключить из разрезов» живёт в модалке правки трека (клик по
// шапке открывает модалку; свитч применяется сразу, Escape закрывает
// модалку без сохранения полей, не откатывая уже применённый свитч).
async function toggleTrackExclusion(page, trackId) {
  await page.mouse.move(10, 10);
  await page.locator(`[data-track-id="${trackId}"] .track__name`).click();
  const modal = page.locator('.modal--open, .modal-wrapper--open').first();
  // В модалке трека два свитча (исключение из разрезов и завершение
  // при переносе) — таргет по уникальному id exclusion-свитча.
  const exclusionSwitch = modal.locator('#js-switch-track-edit-exclude');
  await exclusionSwitch.waitFor();
  await exclusionSwitch.click();
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'detached' });
}

test('исключение трека из разрезов: свитч в модалке правки, задачи пропадают из секций, трек-разрез остаётся', async (t) => {
  const page = await setup(t, { tasks: excludeTasks });
  await page.locator('[data-track-id="A"]').first().waitFor();
  const storedTrack = async () => (await readStoredBoard(page)).tracks.find((track) => track.id === 'A');

  // Модалка правки: секция «Автоматизация» с двумя свитчами, сняты по умолчанию.
  await page.locator('[data-track-id="A"] .track__name').click();
  let modal = page.locator('.modal-wrapper--open');
  await modal.waitFor();
  assert.equal(await modal.locator('.settings-caption').textContent(), 'Автоматизация', 'секция «Автоматизация»');
  assert.equal(await modal.locator('.settings-row').count(), 2, 'два свитча в секции');
  assert.equal(await modal.locator('.settings-switch:checked').count(), 0, 'свитчи сняты по умолчанию');
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'detached' });

  // Включение: задачи трека A пропадают из разреза исполнителей.
  await toggleTrackExclusion(page, 'A');
  assert.equal((await storedTrack()).excludedFromCuts, true, 'флаг персистится на треке');
  await switchCut(page, 'Исполнители');
  await page.locator('[data-section-id]').first().waitFor();
  await page.waitForTimeout(200);
  assert.deepEqual(await sectionOrder(page, 'Ася'), [], 'задачи исключённого трека не выводятся');
  assert.deepEqual(await sectionOrder(page, 'Оля'), ['e2'], 'задачи остальных треков на месте');
  assert.deepEqual(
    await page.locator('[data-section-id="assignee:asya"] .track-header__count').allTextContents(),
    [],
    'счётчик секции пуст',
  );

  // В разрезе треков задача остаётся в треке A.
  await switchCut(page, 'Треки');
  await page.locator('[data-track-id="A"] [data-task-id="e1"]').waitFor();

  // Свитч отражает включённый флаг при повторном открытии; выключение возвращает задачи.
  await toggleTrackExclusion(page, 'A');
  assert.equal((await storedTrack()).excludedFromCuts, undefined, 'выключение нормализует флаг к отсутствию');
  await switchCut(page, 'Исполнители');
  await page.locator('[data-section-id]').first().waitFor();
  assert.deepEqual(await sectionOrder(page, 'Ася'), ['e1'], 'после выключения задачи возвращаются');
});

test('свитч отражает персистенный флаг при открытии модалки правки', async (t) => {
  const page = await setup(t, { tasks: excludeTasks });
  await page.locator('[data-track-id="A"]').first().waitFor();
  await writeStoredBoard(page, {
    tracks: [{ id: 'A', name: 'A', color: 'blue', excludedFromCuts: true }, { id: 'B', name: 'B', color: 'violet' }],
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('[data-track-id="A"] [data-task-id]').first().waitFor();

  await page.locator('[data-track-id="A"] .track__name').click();
  const modal = page.locator('.modal-wrapper--open');
  await modal.waitFor();
  assert.equal(await modal.locator('.settings-switch:checked').count(), 1, 'свитч включён вместе с флагом трека');
  await page.keyboard.press('Escape');
});

test('свитч в модалке создания: флаг уходит на созданный трек', async (t) => {
  // Борд с задачей: setup ждёт [data-task-id] — на пустой доске ждём трек.
  const page = await setup(t, { tasks: [task('x', { trackId: 'A' })] });
  await page.locator('[data-track-id="A"]').first().waitFor();
  await page.mouse.move(10, 10);

  await page.locator('.track--new').click();
  const modal = page.locator('.modal-wrapper--open');
  await modal.waitFor();
  assert.equal(await modal.locator('.settings-switch:checked').count(), 0, 'свитчи сняты по умолчанию');
  // В модалке создания два свитча — включаем exclusion по уникальному id.
  await modal.locator('#js-switch-track-exclude').click();
  await modal.locator('input.input--track').fill('Скрытый');
  await modal.locator('button[type="submit"]').click();
  await modal.waitFor({ state: 'detached' });

  const created = (await readStoredBoard(page)).tracks.find((track) => track.name === 'Скрытый');
  assert.equal(created.excludedFromCuts, true, 'флаг персистится на созданном треке');
});

test('исключённый трек: набор секций тегов не сужается, секция остаётся пустой', async (t) => {
  const page = await setup(t, { tasks: excludeTasks });
  await page.locator('[data-track-id="A"]').first().waitFor();
  await toggleTrackExclusion(page, 'A');
  await switchCut(page, 'Теги');
  await page.locator('[data-section-id]').first().waitFor();
  // Секция «Релиз» построена из задачи исключённого трека и остаётся видимой, но пустой.
  assert.ok(await page.locator(`[data-section-id="${tagSectionKey('релиз')}"]`).count(), 'секция остаётся в наборе');
  assert.deepEqual(await sectionOrder(page, 'релиз'), [], 'содержимое пустое');
  assert.deepEqual(await sectionOrder(page, 'none'), ['e2'], 'задачи остальных треков в «Без тегов»');
});

test('исключение создаёт undo-точку', async (t) => {
  const page = await setup(t, { tasks: excludeTasks });
  await page.locator('[data-track-id="A"]').first().waitFor();
  await toggleTrackExclusion(page, 'A');
  await switchCut(page, 'Исполнители');
  await page.locator('[data-section-id]').first().waitFor();
  assert.deepEqual(await sectionOrder(page, 'Ася'), []);
  await page.keyboard.press('Control+KeyZ');
  assert.deepEqual(await sectionOrder(page, 'Ася'), ['e1'], 'undo возвращает задачи в разрез');
  await switchCut(page, 'Треки');
  assert.equal(
    (await readStoredBoard(page)).tracks.find((track) => track.id === 'A').excludedFromCuts,
    undefined,
    'undo откатывает флаг на треке',
  );
});

test('настройка «Показывать пустые треки в разрезах»: по умолчанию пустые секции видны, выключение их скрывает', async (t) => {
  const page = await setup(t);
  await page.locator('[data-task-id]').first().waitFor();
  await switchCut(page, 'Исполнители');
  await page.locator('[data-section-id]').first().waitFor();
  // По умолчанию настройка включена: пустая секция Димы видна.
  assert.ok(await page.locator('[data-section-id="assignee:dima"]').count(), 'пустая секция видна по умолчанию');

  // Выключаем настройку в модалке — применяется сразу, без перезагрузки.
  await page.locator('button[aria-label="Меню пользователя"]').click();
  await page.locator('.user-menu__item:has-text("Настройки")').click();
  await page.locator('#js-checkbox-show-empty-cuts').click();
  await page.keyboard.press('Escape');
  await page.locator('.modal-wrapper--open').waitFor({ state: 'detached' });

  assert.equal(await page.locator('[data-section-id="assignee:dima"]').count(), 0, 'пустая секция скрыта');
  assert.ok(await page.locator('[data-section-id="assignee:asya"]').count(), 'секция с задачами видна');
  assert.deepEqual(await sectionOrder(page, 'none'), ['none'], '«Без …» видима, пока в ней есть задачи');
  assert.equal(
    await page.evaluate(() => localStorage.getItem('dk_show_empty_cut_sections')),
    'false',
    'настройка персистится',
  );

  // Разрез «по трекам» не трогается: пустой трек B остаётся видимым.
  await switchCut(page, 'Треки');
  assert.ok(await page.locator('[data-track-id="B"]').count(), 'пустой трек виден в разрезе треков');

  // Включение настройки возвращает пустые секции.
  await switchCut(page, 'Исполнители');
  await page.locator('button[aria-label="Меню пользователя"]').click();
  await page.locator('.user-menu__item:has-text("Настройки")').click();
  await page.locator('#js-checkbox-show-empty-cuts').click();
  await page.keyboard.press('Escape');
  await page.locator('.modal-wrapper--open').waitFor({ state: 'detached' });
  assert.ok(await page.locator('[data-section-id="assignee:dima"]').count(), 'пустая секция возвращается');
});

test('наложенный скроллбар: высота треков не прыгает при появлении и пропадании переполнения', async (t) => {
  const initialTracks = [{ id: 'A', name: 'A', color: 'blue' }, { id: 'B', name: 'B', color: 'violet' }, { id: 'C', name: 'C', color: 'green' }];
  const page = await setup(t, {
    selections: [],
    tracks: initialTracks,
    tasks: [
      task('t1', { trackId: 'A' }),
      task('t2', { trackId: 'B' }),
      task('t3', { trackId: 'C' }),
    ],
  });
  // Узкое окно: лента скроллится.
  await page.setViewportSize({ width: 900, height: 800 });
  await page.locator('[data-task-id]').first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  const state = () => page.evaluate(() => {
    const scroller = document.querySelector('.tracks-scroller');
    return {
      trackH: document.querySelector('.track').offsetHeight,
      scrollable: scroller.scrollWidth > scroller.clientWidth,
      consumed: scroller.offsetHeight - scroller.clientHeight,
    };
  });
  const withOverflow = await state();
  assert.equal(withOverflow.scrollable, true, 'лента переполнена');
  assert.equal(withOverflow.consumed, 0, 'нативный скроллбар не занимает место');

  // Переполнение пропадает (один трек): высота трека остаётся той же.
  const originalBoard = await readStoredBoard(page);
  await writeStoredBoard(page, {
  selections: [], tracks: [initialTracks[0]], tasks: originalBoard.tasks.filter((task) => task.trackId === 'A') });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('[data-task-id]').first().waitFor();
  await page.waitForTimeout(300);
  const noOverflow = await state();
  assert.equal(noOverflow.scrollable, false, 'переполнение пропало');
  assert.equal(noOverflow.consumed, 0, 'и без переполнения место не резервируется');
  assert.equal(noOverflow.trackH, withOverflow.trackH, 'высота трека не меняется');

  // Ползунок: показывается на ховере, двигается со скроллом, гаснет.
  await writeStoredBoard(page, originalBoard);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('[data-task-id]').first().waitFor();
  await page.locator('.tracks-scroller').hover();
  await page.locator('.tracks-scrollbar--visible').waitFor();
  const before = await page.locator('.tracks-scrollbar__thumb').evaluate((el) => el.style.transform);
  await page.locator('.tracks-scroller').evaluate((el) => { el.scrollLeft = el.scrollWidth; });
  // Событие scroll приходит асинхронно — даём sync() перерисовать ползунок.
  await page.waitForTimeout(150);
  const after = await page.locator('.tracks-scrollbar__thumb').evaluate((el) => el.style.transform);
  assert.notEqual(after, before, 'ползунок двигается со скроллом');
  await page.mouse.move(10, 10);
  await page.locator('.tracks-scrollbar--visible').waitFor({ state: 'detached', timeout: 3000 });
});
