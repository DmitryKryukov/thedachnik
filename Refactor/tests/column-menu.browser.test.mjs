import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture } from './helpers/browser.mjs';

const { setup } = createBrowserFixture({
  username: 'Menu QA', readySelector: '[data-task-id]',
  tracks: [{ id: 'A', name: 'A' }, { id: 'B', name: 'B' }],
  tasks: ['first', 'second'].map((id) => ({
    id, title: id, trackId: 'A', status: 'Open', description: '', assignees: ['Ася'],
    createdAt: '2026-10-22T00:00:00Z',
  })),
});

for (const theme of ['light', 'dark']) {
  test(`sort child survives mouseleave, closes with its parent: ${theme}`, async (t) => {
    const page = await setup(t, { theme });
    await page.locator('[data-track-id="A"] .track-header__menu-btn').click();
    await page.locator('.track-menu__item:has-text("Сортировать")').hover();
    const child = page.locator('.track-sort-menu');
    await child.waitFor();
    await page.mouse.move(1400, 950);
    // Longer than the removed 150 ms close timer; this is the regression itself.
    await page.waitForTimeout(300);
    assert.equal(await child.count(), 1);
    assert.equal(await page.locator('.track-menu__popover').count(), 1);
    await page.keyboard.press('Escape');
    await child.waitFor({ state: 'detached' });
    assert.equal(await page.locator('.track-menu__popover').count(), 0);
  });

  test(`context and hover roots are mutually exclusive, including user menu: ${theme}`, async (t) => {
    const page = await setup(t, { theme });
    await page.locator('[data-track-id="A"] .track__name').click({ button: 'right' });
    await page.locator('.track-context-menu').waitFor();
    await page.locator('[data-track-id="B"] .track-header__menu-btn').hover();
    await page.locator('[data-track-id="B"] .track-menu__popover').waitFor();
    assert.equal(await page.locator('.track-context-menu').count(), 0);
    await page.locator('[data-track-id="A"] .track__name').click({ button: 'right' });
    await page.locator('.track-context-menu').waitFor();
    assert.equal(await page.locator('.track-menu__popover').count(), 0);
    await page.locator('.main-header__icon-btn--avatar').hover();
    await page.locator('.user-menu__popover').waitFor();
    assert.equal(await page.locator('.track-context-menu').count(), 0);
  });

  test(`tall menu stays inside viewport; internal scroll keeps it open: ${theme}`, async (t) => {
    const page = await setup(t, { theme, height: 375 });
    await page.locator('[data-track-id="A"] .track__name').click({ button: 'right' });
    const menu = page.locator('.track-context-menu');
    await menu.waitFor();
    const box = await menu.boundingBox();
    assert.ok(box.y >= 7 && box.y + box.height <= 368, 'menu fits between viewport margins');
    const scrollable = await menu.evaluate((element) => element.scrollHeight > element.clientHeight);
    assert.equal(scrollable, true, 'commands keep their size and scroll internally');
    await menu.evaluate((element) => { element.scrollTop = element.scrollHeight; });
    await page.waitForTimeout(50);
    assert.equal(await menu.count(), 1);
    const last = menu.locator('.track-menu__item').last();
    const lastBox = await last.boundingBox();
    assert.ok(lastBox.y >= box.y && lastBox.y + lastBox.height <= box.y + box.height + 1);
    // A scroll of the board is outside the popup family and must dismiss it.
    await page.locator('.tracks-scroller').evaluate((element) => element.dispatchEvent(new Event('scroll')));
    await menu.waitFor({ state: 'detached' });
  });

  test(`sections reuse dismissal without acquiring track clipboard actions: ${theme}`, async (t) => {
    const page = await setup(t, { theme });
    await page.locator('.main-header__cut-set label:has-text("Исполнители")').click();
    const section = page.locator('[data-section-id]').filter({ has: page.locator('.track__name', { hasText: 'Ася' }) });
    await section.locator('.track__name').click({ button: 'right' });
    const menu = section.locator('.track-context-menu');
    await menu.waitFor();
    assert.deepEqual(await menu.locator('.track-menu__item-label').allTextContents(), ['Добавить задачу', 'Сортировать']);
    await menu.locator('button:has-text("Сортировать")').hover();
    await page.locator('.track-sort-menu').waitFor();
    await page.mouse.move(1400, 950);
    await page.waitForTimeout(300);
    assert.equal(await page.locator('.track-sort-menu').count(), 1);
    await page.mouse.click(1400, 950);
    await menu.waitFor({ state: 'detached' });
    assert.equal(await page.locator('.track-sort-menu').count(), 0);
  });
}
