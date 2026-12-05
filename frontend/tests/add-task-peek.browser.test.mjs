import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture, tagSectionKey } from './helpers/browser.mjs';

// Кнопка «Добавить задачу» живёт за нижней кромкой вьюпорта. По наведению на
// колонку футер выезжает снизу, а уход курсора уводит его обратно — оба
// движения плавные (0.34s, ease-out-quint). Пустой разрез — ни одной задачи ни
// в одной колонке — держит кнопки на виду во всех колонках сразу; после
// создания первой задачи они синхронно уходят вниз. Механика общая для
// колонок разрезов и выборок (единая оболочка колонки).
function task(id, fields = {}) {
  return { id, title: id, trackId: 'A', description: '', status: 'Open', createdAt: '2026-10-22T00:00:00Z', ...fields };
}

// Пустой разрез: пустое состояние и сценарий «первая задача».
const emptyBoard = createBrowserFixture({
  username: 'Peek QA', readySelector: '.track__add-task', motion: true,
  tracks: [{ id: 'A', name: 'Огород' }, { id: 'B', name: 'Дом' }],
  tasks: [],
});

// Непустой разрез: анимация ховера и колонки-секции альтернативного разреза.
const fullBoard = createBrowserFixture({
  username: 'Peek QA 2', readySelector: '[data-task-id]', motion: true,
  tracks: [{ id: 'A', name: 'Огород' }, { id: 'B', name: 'Дом' }],
  tasks: [task('t1', { title: 'Полить', tags: ['релиз'] })],
});

// Состояние футера колонки: сдвиг (dy), геометрия относительно вьюпорта и
// параметры transition (мгновенность против плавности).
function footerState(page, columnSelector) {
  return page.locator(`${columnSelector} .track__footer`).evaluate((el) => {
    const style = getComputedStyle(el);
    const dy = style.transform === 'none' || style.transform === ''
      ? 0
      : (() => {
        try { return new DOMMatrixReadOnly(style.transform).f; }
        catch { return 0; }
      })();
    const rect = el.getBoundingClientRect();
    return {
      dy,
      top: rect.top,
      bottom: rect.bottom,
      viewportHeight: window.innerHeight,
      duration: style.transitionDuration,
      easing: style.transitionTimingFunction,
    };
  });
}

const isHidden = (state) => state.top >= state.viewportHeight - 1;
const isVisible = (state) => Math.abs(state.dy) < 0.5 && state.bottom <= state.viewportHeight + 1;

test('пустой разрез держит кнопки на виду, после первой задачи они уходят вниз', async (t) => {
  const page = await emptyBoard.setup(t);
  await page.waitForTimeout(400);
  assert.equal(await page.locator('[data-board-columns]').getAttribute('data-add-tasks'), 'always',
    'пустой разрез помечен атрибутом');

  for (const id of ['A', 'B']) {
    assert.ok(isVisible(await footerState(page, `[data-track-id="${id}"]`)),
      `кнопка колонки ${id} видна без наведения`);
  }

  // Первая задача: ховер выдвигает кнопку мгновенно, клик открывает модалку.
  await page.locator('[data-track-id="A"]').hover();
  await page.locator('[data-track-id="A"] .track__add-task').click();
  const modal = page.locator('.modal-wrapper--open');
  await modal.waitFor();
  await modal.locator('textarea').first().fill('Первая');
  await modal.locator('button[type="submit"]').click();
  await modal.waitFor({ state: 'detached' });

  // Кнопки синхронно уходят вниз — все колонки, без оглядки на ховер.
  await page.mouse.move(4, 4);
  await page.waitForTimeout(600);
  assert.equal(await page.locator('[data-board-columns]').getAttribute('data-add-tasks'), null,
    'разрез больше не пустой');
  for (const id of ['A', 'B']) {
    assert.ok(isHidden(await footerState(page, `[data-track-id="${id}"]`)),
      `кнопка колонки ${id} спрятана за вьюпортом`);
  }
});

test('ховер выдвигает кнопку плавно, уход уводит плавно (ease-out-quint)', async (t) => {
  const page = await fullBoard.setup(t);
  const atRest = await footerState(page, '[data-track-id="A"]');
  assert.ok(isHidden(atRest), 'по умолчанию кнопка за вьюпортом снизу');
  const easing = await page.evaluate(() => getComputedStyle(document.documentElement)
    .getPropertyValue('--ease-out-quint').trim());

  // Наведение — плавно: тот же transition, что и на уходе.
  await page.locator('[data-track-id="A"]').hover();
  const entering = await footerState(page, '[data-track-id="A"]');
  assert.ok(entering.duration.startsWith('0.3'), `появление плавное (${entering.duration})`);
  assert.equal(entering.easing, easing, 'единый изинг --ease-out-quint');
  await page.waitForTimeout(500);
  assert.ok(isVisible(await footerState(page, '[data-track-id="A"]')), 'кнопка внизу колонки, в пределах вьюпорта');
  // Дивайдер не моргает: и под курсором на самой кнопке он остаётся
  // видимым — футер едет одним куском, как задумано.
  await page.locator('[data-track-id="A"] .track__add-task').hover();
  const dividerOpacity = await page.locator('[data-track-id="A"] .track__footer-divider')
    .evaluate((el) => getComputedStyle(el).opacity);
  assert.equal(dividerOpacity, '0.62', 'дивайдер виден и под курсором на кнопке');
  assert.ok(isHidden(await footerState(page, '[data-track-id="B"]')),
    'соседняя колонка остаётся скрытой');

  // Уход — тоже плавно: кнопка едет вниз, а не прыжком исчезает.
  await page.mouse.move(4, 4);
  const leaving = await footerState(page, '[data-track-id="A"]');
  assert.ok(leaving.duration.startsWith('0.3'), `уход плавный (${leaving.duration})`);
  assert.equal(leaving.easing, easing, 'единый изинг --ease-out-quint');
  assert.ok(leaving.dy < atRest.dy - 2,
    `кнопка в пути, а не прыжком: ${Math.round(leaving.dy)} из ${Math.round(atRest.dy)}`);
  await page.waitForTimeout(500);
  assert.ok(isHidden(await footerState(page, '[data-track-id="A"]')), 'уехала за вьюпорт');
});

test('механика работает и в колонках-секциях альтернативного разреза', async (t) => {
  const page = await fullBoard.setup(t);
  await page.locator('.main-header__cut-set label:has-text("Теги")').click();
  const section = `[data-section-id="${tagSectionKey('релиз')}"]`;
  await page.locator(section).waitFor();
  assert.ok(isHidden(await footerState(page, section)), 'кнопка секции за вьюпортом');

  await page.locator(section).hover();
  const entering = await footerState(page, section);
  assert.ok(entering.duration.startsWith('0.3'), `появление плавное (${entering.duration})`);
  await page.waitForTimeout(500);
  assert.ok(isVisible(await footerState(page, section)), 'кнопка секции видна');
  await page.mouse.move(4, 4);
  const leaving = await footerState(page, section);
  assert.ok(leaving.duration.startsWith('0.3'), `уход плавный (${leaving.duration})`);
});
