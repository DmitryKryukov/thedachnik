import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture, typeSectionKey, tagSectionKey } from './helpers/browser.mjs';

const seededBoard = {
  version: 4,
  tracks: [
    { id: 'A', name: 'Огород', color: 'green' },
    { id: 'D', name: 'Дефолт' },
  ],
  tasks: [{ id: 't1', title: 'Полить', trackId: 'A', status: 'Open', createdAt: '2026-10-22T00:00:00Z' }],
  tags: [{ id: 'tagD', name: 'Тэг' }, { id: 'tagC', name: 'Цветной', color: 'cyan' }],
  types: [{ id: 'typeD', name: 'Тип' }, { id: 'typeC', name: 'Цветной', color: 'blue' }],
  assignees: [{ id: 'asD', name: 'Дефолт' }, { id: 'asC', name: 'Цветной', color: 'pink' }],
};

const { setup } = createBrowserFixture({ username: 'Tint QA' });
async function setupBoard(t) {
  const page = await setup(t);
  await page.locator('input.user-menu__file-input').setInputFiles({ name: 'board.json',
    mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(seededBoard)) });
  await page.locator('[data-task-id="t1"]').waitFor();
  return page;
}

// Задача с цветными значениями во всех альтернативных разрезах: она
// лежит в цветной секции — её источник тинтует гост. Перенос в
// дефолтную секцию должен краситься дефолтным серым, а не цветом
// источника (как в ленте треков: targetTrack ? color : source).
const coloredTasks = [{ id: 't2', title: 'Цвет', trackId: 'A', status: 'Open',
  type: 'Цветной', tags: ['Цветной'], assignees: ['asC'], createdAt: '2026-10-22T00:00:00Z' }];

// Гост-задача красится цветом колонки-цели: значение инлайн-переменной
// --track-color на бэдропе госта (то же для дефолтных колонок — по
// аналогии с треками).
async function ghostTint(page, target) {
  const card = await page.locator('[data-task-id="t1"]').boundingBox();
  const box = await target.boundingBox();
  await page.mouse.move(card.x + card.width / 2, card.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.locator('.drag-ghost').waitFor();
  const tint = await page.locator('.drag-ghost .drag-task-backdrop').evaluate(
    (node) => node.style.getPropertyValue('--track-color'),
  );
  await page.mouse.up();
  await page.locator('.drag-ghost').waitFor({ state: 'detached' });
  return tint;
}

test('дефолтные колонки красят гост как трек: трек, тег, тип, исполнитель', async (t) => {
  const page = await setupBoard(t);
  // Дефолтные колонки красят гост дефолтным серым — одинаково в ленте
  // треков и во всех разрезах (--track-placeholder).
  const trackTint = await ghostTint(page, page.locator('[data-track-id="D"]'));
  assert.equal(trackTint, 'var(--track-placeholder)', 'трек-дефолт: дефолтный серый');
  await page.locator('.segmented-control__option:has(input[value="tag"])').click();
  await page.locator(`[data-section-id=${JSON.stringify(tagSectionKey('Тэг'))}]`).waitFor();
  const tagTint = await ghostTint(page, page.locator(`[data-section-id=${JSON.stringify(tagSectionKey('Тэг'))}]`));
  assert.equal(tagTint, trackTint, 'тег-дефолт: дефолтный серый как у трека');
  await page.locator('.segmented-control__option:has(input[value="type"])').click();
  await page.locator(`[data-section-id=${JSON.stringify(typeSectionKey('Тип'))}]`).waitFor();
  const typeTint = await ghostTint(page, page.locator(`[data-section-id=${JSON.stringify(typeSectionKey('Тип'))}]`));
  assert.equal(typeTint, trackTint, 'тип-дефолт: дефолтный серый как у трека');
  await page.locator('.segmented-control__option:has(input[value="assignee"])').click();
  await page.locator(`.task-section--assignee-entity`).first().waitFor();
  const assigneeTint = await ghostTint(page, page.locator('.task-section--assignee-entity').first());
  assert.equal(assigneeTint, trackTint, 'исполнитель-дефолт: дефолтный серый как у трека');
  // Цветные колонки по-прежнему тинтят явно.
  await page.locator('.segmented-control__option:has(input[value="tag"])').click();
  await page.locator(`[data-section-id=${JSON.stringify(tagSectionKey('Цветной'))}]`).waitFor();
  const coloredTagTint = await ghostTint(page, page.locator(`[data-section-id=${JSON.stringify(tagSectionKey('Цветной'))}]`));
  assert.match(coloredTagTint, /track-cyan/, 'тег с цветом тинтит явно');
});

test('computed фон госта на дефолтных колонках совпадает с треками', async (t) => {
  const page = await setupBoard(t);
  const ghostBg = async (target) => {
    const card = await page.locator('[data-task-id="t1"]').boundingBox();
    const box = await target.boundingBox();
    await page.mouse.move(card.x + card.width / 2, card.y + 10);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.locator('.drag-ghost').waitFor();
    const bg = await page.locator('.drag-ghost .drag-task-backdrop').evaluate(
      (node) => getComputedStyle(node).backgroundColor,
    );
    await page.mouse.up();
    await page.locator('.drag-ghost').waitFor({ state: 'detached' });
    return bg;
  };
  const trackBg = await ghostBg(page.locator('[data-track-id="D"]'));
  await page.locator('.segmented-control__option:has(input[value="tag"])').click();
  await page.locator(`[data-section-id=${JSON.stringify(tagSectionKey('Тэг'))}]`).waitFor();
  const tagBg = await ghostBg(page.locator(`[data-section-id=${JSON.stringify(tagSectionKey('Тэг'))}]`));
  console.log('TRACK bg', trackBg);
  console.log('TAG bg', tagBg);
  assert.equal(tagBg, trackBg, 'дефолтный тег красит гост как трек-дефолт');
});

// Цветной источник → дефолтная цель: гост красится дефолтным серым, а не
// цветом секции-источника. Регрессия: раньше `??` в альтернативном
// разрезе падал на цвет источника, и дефолтная цель не сбрасывала тинт.
test('дефолтная цель сбрасывает цвет источника в теге, типе, исполнителе', async (t) => {
  const page = await setup(t);
  await page.locator('input.user-menu__file-input').setInputFiles({ name: 'board.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ...seededBoard, tasks: coloredTasks })) });
  await page.locator('[data-task-id="t2"]').waitFor();
  const tint = async (target) => {
    const card = await page.locator('[data-task-id="t2"]').boundingBox();
    const box = await target.boundingBox();
    await page.mouse.move(card.x + card.width / 2, card.y + 10);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.locator('.drag-ghost').waitFor();
    const value = await page.locator('.drag-ghost .drag-task-backdrop').evaluate(
      (node) => node.style.getPropertyValue('--track-color'),
    );
    await page.mouse.up();
    await page.locator('.drag-ghost').waitFor({ state: 'detached' });
    return value;
  };
  const none = 'var(--track-placeholder)';
  await page.locator('.segmented-control__option:has(input[value="tag"])').click();
  await page.locator(`[data-section-id=${JSON.stringify(tagSectionKey('Тэг'))}]`).waitFor();
  assert.equal(await tint(page.locator(`[data-section-id=${JSON.stringify(tagSectionKey('Тэг'))}]`)),
    none, 'тег: цветной источник сбрасывается дефолтной целью');
  await page.locator('.segmented-control__option:has(input[value="type"])').click();
  await page.locator(`[data-section-id=${JSON.stringify(typeSectionKey('Тип'))}]`).waitFor();
  assert.equal(await tint(page.locator(`[data-section-id=${JSON.stringify(typeSectionKey('Тип'))}]`)),
    none, 'тип: цветной источник сбрасывается дефолтной целью');
  await page.locator('.segmented-control__option:has(input[value="assignee"])').click();
  await page.locator('.task-section--assignee-entity').first().waitFor();
  assert.equal(await tint(page.locator('.task-section--assignee-entity').first()),
    none, 'исполнитель: цветной источник сбрасывается дефолтной целью');
});

test('перенос задачи: светлая копия сохраняет контраст, оригинал приглушён', async (t) => {
  const page = await setupBoard(t);
  const source = page.locator('[data-task-id="t1"]');
  const card = await source.boundingBox();
  const target = await page.locator('[data-track-id="D"]').boundingBox();
  await page.mouse.move(card.x + 20, card.y + 10);
  await page.mouse.down();
  await page.mouse.move(target.x + 50, target.y + 60);
  const ghost = page.locator('.drag-ghost .drag-task-backdrop');
  await ghost.waitFor();
  const appearance = () => ghost.evaluate((node) => ({
    opacity: getComputedStyle(node.querySelector('.task')).opacity,
    filter: getComputedStyle(node).filter,
  }));
  assert.deepEqual(await appearance(), { opacity: '1', filter: 'none' });
  assert.equal(await source.evaluate((node) => getComputedStyle(node).opacity), '0.4');
  await page.evaluate(() => document.documentElement.dataset.theme = 'dark');
  const dark = await appearance();
  assert.equal(dark.opacity, '0.4');
  assert.match(dark.filter, /brightness\(1\.9\)/);
  await page.mouse.up();
});
