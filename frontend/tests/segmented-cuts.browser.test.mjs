import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture, assigneeSectionKey } from './helpers/browser.mjs';

// Разрез — вид доски (dk_board_view): в тесте одна доска, берём её запись.
async function readBoardCut(page) {
  return page.evaluate(() => {
    const map = JSON.parse(localStorage.getItem('dk_board_view') ?? '{}');
    return Object.values(map)[0]?.cut ?? null;
  });
}

const { setup: createPage } = createBrowserFixture({
  motion: true, tracks: [{ id: 'A', name: 'A' }],
  tasks: [{ id: 'task', title: 'Task', trackId: 'A', description: '', status: 'Open', tags: ['UI'],
    assignees: ['Ася'], createdAt: '2026-10-24T00:00:00Z' }],
});
async function setup(t, options) {
  const page = await createPage(t, options);
  page.setDefaultTimeout(10000);
  return page;
}
const option = (page, value) => page.locator(`.segmented-control__option:has(input[value="${value}"])`);
async function rendered(page, cut) {
  await page.locator(`.main-content[data-board-cut="${cut}"]`).waitFor();
}
async function aligned(page) {
  await page.waitForFunction(() => {
    const group = document.querySelector('.main-header__cut-set');
    if (!group?.querySelector('input:checked') || !group.querySelector('.segmented-control__indicator')) return false;
    const active = group.querySelector('input:checked').parentElement.getBoundingClientRect();
    const indicator = group.querySelector('.segmented-control__indicator').getBoundingClientRect();
    return ['x', 'y', 'width', 'height'].every((key) => Math.abs(active[key] - indicator[key]) <= 1);
  });
}

for (const theme of ['light', 'dark']) {
  test(`muted icons/text, immediate hover and smooth exit: ${theme}`, async (t) => {
    const page = await setup(t, { theme });
    const inactive = option(page, 'assignee');
    assert.equal(await inactive.evaluate((el) => getComputedStyle(el).color), 'rgb(128, 128, 128)');
    assert.equal(await inactive.locator('svg').evaluate((el) => getComputedStyle(el).color), 'rgb(128, 128, 128)');
    assert.equal(await option(page, 'track').evaluate((el) => getComputedStyle(el).color), theme === 'dark' ? 'rgb(255, 255, 255)' : 'rgb(0, 0, 0)');
    await inactive.hover();
    const hovered = await inactive.evaluate((el) => ({
      color: getComputedStyle(el).backgroundColor, duration: getComputedStyle(el).transitionDuration,
      token: getComputedStyle(el).getPropertyValue('--background-raised').trim(),
    }));
    assert.equal(hovered.color, theme === 'dark' ? 'rgb(51, 51, 51)' : 'rgb(227, 228, 227)');
    assert.equal(hovered.duration, '0s');
    await page.mouse.move(0, 0);
    assert.match(await inactive.evaluate((el) => getComputedStyle(el).transitionDuration), /0.3s/);
    assert.match(await inactive.evaluate((el) => getComputedStyle(el).transitionTimingFunction), /0.22, 1, 0.36, 1/);
    await page.screenshot({ path: `/tmp/oc-segmented-${theme}.png` });
  });
}

test('shared indicator moves between chips; one-line cut row scrolls instead of wrapping', async (t) => {
  // Контрол разрезов — не единственный segmented-control: рядом живёт
  // контрол выборок, поэтому все локаторы скоупятся на чипы разрезов.
  const cuts = (page) => page.locator('.main-header__cut-set');
  const page = await setup(t);
  await aligned(page);
  const wideHeight = await cuts(page).evaluate((el) => el.offsetHeight);
  const initialX = await cuts(page).locator('.segmented-control__indicator').evaluate((el) => el.getBoundingClientRect().x);
  await option(page, 'assignee').click();
  const moving = await cuts(page).evaluate((el) => {
    const indicator = el.querySelector('.segmented-control__indicator');
    return { animations: indicator.getAnimations().length,
      x: indicator.getBoundingClientRect().x,
      end: el.querySelector('input:checked').parentElement.getBoundingClientRect().x };
  });
  assert.ok(moving.animations > 0);
  assert.ok(moving.x >= initialX && moving.x < moving.end);
  await aligned(page);
  await page.setViewportSize({ width: 390, height: 800 });
  await aligned(page);
  const narrow = await cuts(page).evaluate((el) => {
    const rows = [...el.querySelectorAll('.segmented-control__option')]
      .map((chip) => Math.round(chip.getBoundingClientRect().y));
    return {
      rows: new Set(rows).size,
      overflows: el.scrollWidth > el.clientWidth,
      scrollbar: getComputedStyle(el).scrollbarWidth,
      gutter: el.offsetHeight - el.clientHeight,
      height: el.offsetHeight,
    };
  });
  assert.equal(narrow.rows, 1, 'chips stay in one line at narrow widths');
  assert.equal(narrow.height, wideHeight, 'cut row height does not grow');
  assert.ok(narrow.overflows, 'overflowing chips scroll horizontally');
  assert.equal(narrow.scrollbar, 'none', 'scrollbar is styled away');
  assert.equal(narrow.gutter, 0, 'no visible scrollbar gutter');
  // Активный разрез доскролливается в зону видимости даже при смене чипа
  // «вслепую» (клик по скрытому радио, без автоскролла Playwright'а).
  await page.evaluate(() => { document.querySelector('.segmented-control input[value="tag"]').click(); });
  await aligned(page);
  const inView = await cuts(page).evaluate((el) => {
    const chip = el.querySelector('input:checked').parentElement.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    return chip.left >= box.left - 1 && chip.right <= box.right + 1;
  });
  assert.ok(inView, 'active chip is scrolled into view');
  await page.screenshot({ path: '/tmp/oc-segmented-mobile.png' });
  await page.evaluate(() => { localStorage.setItem('dk_lang', 'en'); });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await aligned(page);
});

test('board switches on the next frame without fading, blur, movement or input blocking', async (t) => {
  const page = await setup(t);
  const samples = await page.evaluate(async () => {
    const board = document.querySelector('.main-content');
    const initialY = board.getBoundingClientRect().y;
    const samples = [];
    for (const value of ['tag', 'type', 'assignee', 'track', 'assignee', 'track']) {
      document.querySelector(`.segmented-control input[value="${value}"]`).click();
      await new Promise(requestAnimationFrame);
      const style = getComputedStyle(board);
      samples.push({ expected: value, cut: board.dataset.boardCut, opacity: style.opacity,
        filter: style.filter, translate: style.translate, shiftY: board.getBoundingClientRect().y - initialY,
        inert: board.inert, animations: board.getAnimations().length });
    }
    return samples;
  });
  for (const sample of samples) {
    assert.equal(sample.cut, sample.expected, 'new cut is rendered on the first frame');
    assert.equal(sample.opacity, '1');
    assert.equal(sample.filter, 'none');
    assert.equal(sample.translate, 'none');
    assert.equal(sample.shiftY, 0);
    assert.equal(sample.inert, false);
    assert.equal(sample.animations, 0);
  }
  await rendered(page, 'track');
  await aligned(page);
  assert.equal(await page.evaluate(() => readBoardCut(page)), 'track');
  await page.locator('[data-track-id="A"] [data-task-id="task"]').click();
  await page.locator('.modal-wrapper--open .task-modal').waitFor();
});

test('native radio keyboard navigation and Shift+C both select the next cut', async (t) => {
  const page = await setup(t, { motion: false });
  await option(page, 'track').locator('input').focus();
  await page.keyboard.press('ArrowRight');
  await rendered(page, 'tag');
  await aligned(page);
  await page.keyboard.press('Shift+KeyC');
  await rendered(page, 'type');
  assert.equal(await option(page, 'type').locator('input').isChecked(), true);
});

test('reduced motion switches immediately and leaves the board interactive', async (t) => {
  const page = await setup(t, { motion: false });
  await option(page, 'assignee').click();
  await rendered(page, 'assignee');
  await aligned(page);
  assert.equal(await page.locator('.main-content').evaluate((el) => getComputedStyle(el).transitionDuration), '0s');
  await page.locator(`[data-section-id="${assigneeSectionKey('asya')}"] [data-task-id="task"]`).click();
  await page.locator('.modal-wrapper--open .task-modal').waitFor();
});
