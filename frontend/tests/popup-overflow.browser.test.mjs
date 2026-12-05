import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture, readStoredBoard } from './helpers/browser.mjs';

const { setup } = createBrowserFixture({
  username: 'Popup QA', readySelector: '[data-task-id]',
  tracks: [{ id: 'A', name: 'A' }, { id: 'B', name: 'B' }],
  tasks: [{ id: 'task', title: 'Task', trackId: 'A', status: 'Open', description: '', createdAt: '2026-10-22T00:00:00Z' }],
});

async function assertScrollSurface(page, menu, height) {
  await menu.waitFor();
  await menu.evaluate((element, height) => new Promise((resolve, reject) => {
    const deadline = performance.now() + 3000;
    const check = () => {
      const box = element.getBoundingClientRect();
      if (box.y >= 7 && box.bottom <= height - 7) resolve();
      else if (performance.now() > deadline) reject(new Error('popup fits the viewport after resize'));
      else requestAnimationFrame(check);
    };
    check();
  }), height);
  const box = await menu.boundingBox();
  assert.ok(box.y >= 7 && box.y + box.height <= height - 7, 'popup fits the viewport');
  assert.equal(await menu.evaluate((element) => element.scrollHeight > element.clientHeight), true);
  await menu.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  await page.waitForTimeout(50);
  assert.equal(await menu.count(), 1, 'internal scrolling leaves the popup open');
  assert.ok(await menu.evaluate((element) => element.scrollTop > 0));
}

for (const theme of ['light', 'dark']) {
  test(`mobile footer label leaves room for shortcut keycaps: ${theme}`, async (t) => {
    const page = await setup(t, { theme, width: 390, height: 800 });
    await page.locator('[data-track-id="A"]').hover();
    await page.locator('[data-track-id="A"] .track__add-task').click();
    const button = page.locator('.modal-wrapper--open .task-modal button[type="submit"]');
    await button.waitFor();
    const bounds = await button.evaluate((element) => {
      const text = [...element.childNodes].find((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
      const range = document.createRange();
      range.selectNode(text);
      const label = range.getBoundingClientRect();
      const badge = element.querySelector('.button__shortcut').getBoundingClientRect();
      return { labelRight: label.right, badgeLeft: badge.left };
    });
    assert.ok(bounds.labelRight + 8 <= bounds.badgeLeft, 'text and shortcut have separate layout space');
    await page.screenshot({ path: `/tmp/oc-shortcut-${theme}-mobile.png` });
  });

  test(`task context menu scrolls in a short viewport: ${theme}`, async (t) => {
    const page = await setup(t, { theme });
    await page.locator('[data-task-id="task"]').click({ button: 'right' });
    const menu = page.locator('.task-context-menu');
    await menu.waitFor();
    await page.setViewportSize({ width: 1440, height: 200 });
    await assertScrollSurface(page, menu, 200);
    const archive = menu.locator('button').last();
    await archive.click();
    await menu.waitFor({ state: 'detached' });
    assert.equal((await readStoredBoard(page)).tasks.find((task) => task.id === 'task').archived, true);
  });

  test(`user and notification popups keep their content reachable: ${theme}`, async (t) => {
    const page = await setup(t, { theme, height: 200 });
    await page.locator('.main-header__icon-btn--avatar').hover();
    const user = page.locator('.user-menu__popover:not(.user-menu__popover--notifications)');
    await assertScrollSurface(page, user, 200);
    await page.keyboard.press('Escape');
    await page.locator('.main-header__aside > .user-menu').first().locator('button').first().hover();
    await assertScrollSurface(page, page.locator('.user-menu__popover--notifications'), 200);
  });
}

test('Shift pans newly overflowing columns without starting task drag', async (t) => {
  const page = await setup(t);
  for (let i = 0; i < 3; i += 1) {
    await page.locator('.track--new').click();
    const modal = page.locator('.modal-wrapper--open .modal--track');
    await modal.locator('.input--track').fill(`New ${i}`);
    await modal.locator('button[type="submit"]').click();
    await modal.waitFor({ state: 'detached' });
  }
  const scroller = page.locator('.tracks-scroller');
  await scroller.evaluate((element) => { element.scrollLeft = 0; });
  const title = page.locator('[data-task-id="task"] .task__title');
  await title.hover();
  const box = await title.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.keyboard.down('Shift');
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 80, y, { steps: 8 });
  await page.waitForFunction(() => document.querySelector('.tracks-scroller').scrollLeft > 0);
  assert.equal(await scroller.getAttribute('data-grabbing'), 'true');
  assert.equal(await page.locator('.drag-ghost').count(), 0);
  await page.mouse.up();
  await page.keyboard.up('Shift');
  assert.equal(await page.locator('.modal-wrapper--open').count(), 0);
  assert.equal((await readStoredBoard(page)).tasks[0].trackId, 'A');
});
