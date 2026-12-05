import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture } from './helpers/browser.mjs';

// Регрессия «прыжка» сегментеда разрезов при переключении
// «Вся доска ↔ Выборка». В узком окне с выборкой панель разрезов
// переключается между двумя геометриями. Раньше left/width панели и
// transform чипов были тремя независимыми transition: при клике в
// недоехавшую анимацию чипы стартовали на 1–2 кадра раньше панели и
// «прыгали вперёд» с последующим доездом. Теперь всё выводится из одного
// --cut-progress, поэтому доли движения обязаны совпадать покадрово.
const fixture = createBrowserFixture({
  motion: true, username: 'Cut Motion', width: 1112, height: 800,
  readySelector: '[data-board-columns]',
  tracks: [{ id: 'A', name: 'Огород' }],
  tasks: [{ id: 't1', title: 'Полить', trackId: 'A', description: '', status: 'Open', createdAt: '2026-10-22T00:00:00Z' }],
});

async function createSelection(page, name) {
  await page.mouse.move(0, 0);
  await page.locator('.board-select__segments input[value="selection"]').evaluate((el) => el.parentElement.click());
  await page.locator('.board-select__popover').waitFor();
  await page.waitForTimeout(250);
  await page.getByRole('menuitem', { name: 'Создать выборку' }).click();
  const modal = page.locator('.modal-wrapper--open');
  await modal.waitFor();
  await modal.locator('input[placeholder="Название выборки"]').fill(name);
  await page.getByRole('button', { name: 'Создать выборку' }).click();
  await page.locator('.toast', { hasText: 'Выборка создана' }).last().waitFor();
  await page.waitForTimeout(500);
}

const switchTo = async (page, value) => {
  await page.locator(`.board-select__segments input[value="${value}"]`).evaluate((el) => el.parentElement.click());
};

const geometry = (page) => page.evaluate(() => {
  const wrap = document.querySelector('.main-header__cut-wrapper');
  const set = document.querySelector('.main-header__cut-set');
  const w = wrap.getBoundingClientRect();
  return {
    left: w.left,
    width: w.width,
    shift: new DOMMatrixReadOnly(getComputedStyle(set).transform).m41,
    chipsLeft: set.getBoundingClientRect().left,
  };
});

test('переключение вида не рассинхронизирует панель и чипы', async (t) => {
  const page = await fixture.setup(t);
  await createSelection(page, 'Метрика');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);

  const tight = await geometry(page);
  await switchTo(page, 'whole');
  await page.waitForTimeout(500);
  const rest = await geometry(page);
  assert.ok(Math.abs(rest.shift) < 1, 'в «Всей доске» чипы не сдвинуты');
  assert.ok(tight.width > rest.width + 20, 'в выборке панель шире и сдвинута вправо');
  assert.ok(tight.shift > rest.shift + 20, 'в выборке чипы сдвинуты к линии аватара');

  // Покадровый сбор + серия кликов внахлёст: второй/третий клик приходят в
  // недоехавшую анимацию — именно так дефект проявлялся в реальном ролике.
  await page.evaluate(() => {
    window.__cutSamples = [];
    const wrap = document.querySelector('.main-header__cut-wrapper');
    const set = document.querySelector('.main-header__cut-set');
    const t0 = performance.now();
    const tick = () => {
      const w = wrap.getBoundingClientRect();
      window.__cutSamples.push({
        t: performance.now() - t0,
        left: w.left,
        width: w.width,
        shift: new DOMMatrixReadOnly(getComputedStyle(set).transform).m41,
        chipsLeft: set.getBoundingClientRect().left,
      });
      if (performance.now() - t0 < 1400) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  const mark = (name) => page.evaluate((n) => window.__cutSamples.push({ mark: n }), name);
  await mark('selection-1');
  await switchTo(page, 'selection');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(110);
  await mark('whole-2');
  await switchTo(page, 'whole');
  await page.waitForTimeout(110);
  await mark('selection-3');
  await switchTo(page, 'selection');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(700);

  const raw = await page.evaluate(() => window.__cutSamples);
  const lastMark = raw.findLastIndex((s) => s.mark);
  const samples = raw.filter((s, i) => !s.mark && i > lastMark);
  assert.ok(samples.length > 30, 'насэмплено достаточно кадров');

  const widthSpan = tight.width - rest.width;
  const shiftTarget = tight.shift - rest.shift;
  const moving = samples.filter((s) => {
    const pw = (s.width - rest.width) / widthSpan;
    return pw > 0.02 && pw < 0.98;
  });
  assert.ok(moving.length >= 3, 'переход реально анимируется, есть промежуточные кадры');

  // Главное: на каждом кадре доля движения ширины панели и доля движения
  // transform чипов совпадают — иначе чипы «обгоняют» панель (прыжок).
  for (const s of moving) {
    const pw = (s.width - rest.width) / widthSpan;
    const pt = (s.shift - rest.shift) / shiftTarget;
    assert.ok(
      Math.abs(pw - pt) <= 0.03,
      `доли движения разъехались на ${Math.round((pw - pt) * 1000) / 10}% (t=${Math.round(s.t)}ms)`,
    );
  }

  // После последнего клика чипы едут только вперёд, к позиции выборки, без
  // выброса за финал и обратного хода.
  const maxChips = Math.max(...samples.map((s) => s.chipsLeft));
  assert.ok(maxChips <= tight.chipsLeft + 2, 'чипы не уезжают за конечную позицию');
  assert.ok(Math.abs(samples.at(-1).chipsLeft - tight.chipsLeft) <= 2, 'чипы доезжают до конечной позиции');
});
