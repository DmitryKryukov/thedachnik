import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture, readStoredBoard } from './helpers/browser.mjs';

const tracks = Array.from({ length: 8 }, (_, i) => ({ id: `track-${i}`, name: `Трек ${i}` }));
const tasks = tracks.flatMap((track, i) => Array.from({ length: 30 }, (_, j) => ({
  id: `${i}-${j}`, title: `Задача ${i}-${j}`, trackId: track.id, status: 'Open',
  createdAt: '2026-10-24T00:00:00Z', tags: [`Тег ${i}`],
})));
const { setup } = createBrowserFixture({ tracks, tasks, width: 900, height: 700 });
const scrollLeft = (page) => page.locator('.tracks-scroller').evaluate((el) => el.scrollLeft);

async function beginDrag(page, selector) {
  const box = await page.locator(selector).boundingBox();
  await page.mouse.move(box.x + 25, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 35, box.y + box.height / 2);
  await page.locator('.drag-ghost').waitFor();
}

async function assertStopped(page) {
  // Collapsing drop gaps can clamp scrollLeft as the board becomes narrower.
  // Check for continued scrolling after those layout transitions have settled.
  await page.locator('[data-board-columns]').evaluate(async (el) => {
    await new Promise(requestAnimationFrame);
    await Promise.all(el.getAnimations({ subtree: true }).map((animation) => animation.finished.catch(() => {})));
  });
  const before = await scrollLeft(page);
  await page.waitForTimeout(150);
  assert.equal(await scrollLeft(page), before, 'подскролл остановлен');
}

for (const [theme, motion] of [['light', true], ['dark', false]]) {
  for (const kind of ['task', 'track']) {
    test(`неподвижный драг у края: вправо, влево, остановка и отмена (${kind}, ${theme}, motion=${motion})`, async (t) => {
      const page = await setup(t, { theme, motion });
      await beginDrag(page, kind === 'task' ? '[data-task-id="0-0"] .task__title' : '[data-track-id="track-0"] .track__name');
      await page.mouse.move(895, 300);
      await page.waitForFunction(() => document.querySelector('.tracks-scroller').scrollLeft > 350);
      const first = await scrollLeft(page);
      await page.waitForFunction((left) => document.querySelector('.tracks-scroller').scrollLeft > left + 100, first);
      // Holding the pointer still must also advance the highlighted drop destination.
      if (kind === 'task') {
        const target = await page.locator('[data-board-columns] .track--drop').getAttribute('data-track-id');
        assert.notEqual(target, 'track-0');
      } else {
        const gap = await page.locator('[data-board-columns] .track--drop-gap, [data-board-columns] .track--drop-gap-end').getAttribute('data-track-id');
        assert.notEqual(gap, 'track-1');
      }
      await page.mouse.move(450, 300);
      await assertStopped(page);
      const right = await scrollLeft(page);
      await page.mouse.move(5, 300);
      await page.waitForFunction((left) => document.querySelector('.tracks-scroller').scrollLeft < left - 100, right);
      await page.keyboard.press('Escape');
      await page.mouse.up();
      await page.locator('.drag-ghost').waitFor({ state: 'detached' });
      await assertStopped(page);
      assert.deepEqual((await readStoredBoard(page)).tracks.map((track) => track.id), tracks.map((track) => track.id));
      assert.equal((await readStoredBoard(page)).tasks.find((task) => task.id === '0-0').trackId, 'track-0');
    });
  }
}

for (const kind of ['task', 'track']) {
  test(`дроп после подскролла до конца ленты без дополнительного движения (${kind})`, async (t) => {
    const page = await setup(t);
    await beginDrag(page, kind === 'task' ? '[data-task-id="0-0"] .task__title' : '[data-track-id="track-0"] .track__name');
    await page.mouse.move(895, 300);
    await page.waitForFunction(() => {
      const el = document.querySelector('.tracks-scroller');
      return el.scrollLeft >= el.scrollWidth - el.clientWidth - 1;
    });
    await page.mouse.up();
    await page.locator('.drag-ghost').waitFor({ state: 'detached' });
    const board = await readStoredBoard(page);
    if (kind === 'task') {
      assert.equal(board.tasks.find((task) => task.id === '0-0').trackId, 'track-7');
    } else {
      assert.deepEqual(board.tracks.map((track) => track.id), [...tracks.slice(1), tracks[0]].map((track) => track.id));
    }
    await assertStopped(page);
  });
}

for (const cut of ['track', 'tag']) {
  test(`вертикальный подскролл только под курсором, вверх/вниз и отмена (${cut})`, async (t) => {
    const page = await setup(t, { settings: { dk_cut: cut } });
    await beginDrag(page, '[data-task-id="0-0"] .task__title');
    const lists = page.locator('[data-board-columns] .task-scroller');
    const box = await lists.nth(1).boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height - 2);
    await page.waitForFunction(() => document.querySelectorAll('[data-board-columns] .task-scroller')[1].scrollTop > 200);
    assert.equal(await lists.nth(0).evaluate((el) => el.scrollTop), 0, 'соседний список не скроллится');
    const down = await lists.nth(1).evaluate((el) => el.scrollTop);
    await page.mouse.move(box.x + box.width / 2, box.y + 2);
    await page.waitForFunction((top) => document.querySelectorAll('[data-board-columns] .task-scroller')[1].scrollTop < top - 100, down);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    const stopped = await lists.nth(1).evaluate((el) => el.scrollTop);
    await page.waitForTimeout(150);
    assert.equal(await lists.nth(1).evaluate((el) => el.scrollTop), stopped);
  });
}
