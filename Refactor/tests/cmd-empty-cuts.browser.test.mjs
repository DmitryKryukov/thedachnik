import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture, readStoredBoard } from './helpers/browser.mjs';

const tasks = [
  { id: 'open', title: 'Open', trackId: 'A', description: '', status: 'Open', createdAt: '2026-10-24T00:00:00Z', assignees: ['Ася'], tags: ['A'], type: 'new-component' },
  { id: 'closed', title: 'Closed', trackId: 'A', description: '', status: 'Closed', createdAt: '2026-10-24T00:00:00Z', assignees: ['Влад'], tags: ['B'], type: 'improvement' },
];
const { setup: createPage } = createBrowserFixture({ tasks, tracks: [{ id: 'A', name: 'A' }, { id: 'B', name: 'Empty' }],
  settings: { dk_hide_completed: true } });
async function setup(t, settings = {}, options = {}) {
  const page = await createPage(t, { ...options, settings });
  page.setDefaultTimeout(10000);
  return page;
}
const chip = (page, cut) => page.locator(`.segmented-control__option:has(input[value="${cut}"])`);
async function select(page, cut, meta = false, part = '') {
  const label = chip(page, cut);
  await (part ? label.locator(part) : label).click({ modifiers: meta ? ['Meta'] : [] });
  assert.equal(await label.locator('input').isChecked(), true);
  assert.equal(await page.locator('.main-content').getAttribute('data-board-cut'), cut);
}
async function count(page, expected) {
  assert.equal(await page.locator('.main-content [data-section-id]').count(), expected);
}
async function settings(page) {
  await page.locator('button[aria-label="Меню пользователя"]').click();
  await page.locator('.user-menu__item', { hasText: 'Настройки' }).click();
}

for (const [cut, all, other] of [['assignee', 5, 'type'], ['type', 7, 'tag'], ['tag', 3, 'assignee']]) {
  // Секция «Без …» видима всегда, даже пустая: при скрытии пустых колонок
  // остаётся «Без …» плюс секции с видимыми задачами (у type — «Без типа»
  // и секция типа задачи 'open').
  const hidden = 2;
  for (const baseline of [true, false]) {
    test(`Cmd-click in ${cut}, baseline=${baseline}: invert, repeat, restore and reload`, async (t) => {
      const page = await setup(t, { dk_show_empty_cut_sections: baseline });
      const before = await readStoredBoard(page);
      await select(page, cut, true, '.segmented-control__text');
      await count(page, baseline ? hidden : all);
      await select(page, cut, true, 'svg');
      await count(page, baseline ? all : hidden);
      await select(page, cut, true);
      await count(page, baseline ? hidden : all);
      await select(page, cut);
      await count(page, baseline ? all : hidden);
      await select(page, other, true);
      await select(page, cut);
      await count(page, baseline ? all : hidden);
      await select(page, cut, true);
      assert.equal(await page.evaluate(() => localStorage.getItem('dk_show_empty_cut_sections')), String(baseline));
      assert.deepEqual(await readStoredBoard(page), before, 'view gesture does not change board data');
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('.main-header').waitFor();
      await count(page, baseline ? all : hidden);
      await select(page, 'track', true);
      assert.equal(await page.locator('.main-content [data-track-id]').count(), 2, 'track strip keeps empty tracks');
    });
  }
}

test('new switch applies immediately, persists, and global setting changes reset the temporary mode', async (t) => {
  const page = await setup(t);
  await select(page, 'assignee', true);
  await count(page, 2);
  await settings(page);
  const toggle = page.locator('#js-checkbox-cmd-toggle-empty-cuts');
  assert.equal(await toggle.isChecked(), true);
  await toggle.uncheck();
  await page.keyboard.press('Escape');
  await count(page, 5);
  await select(page, 'assignee', true);
  await count(page, 5);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.main-header').waitFor();
  await select(page, 'type', true);
  await count(page, 7);
  await settings(page);
  assert.equal(await toggle.isChecked(), false);
  await toggle.check();
  await page.keyboard.press('Escape');
  await select(page, 'type', true);
  await count(page, 2);
  await settings(page);
  await page.locator('#js-checkbox-show-empty-cuts').uncheck();
  await page.keyboard.press('Escape');
  await count(page, 2);
  await settings(page);
  await page.locator('#js-checkbox-show-empty-cuts').check();
  await page.keyboard.press('Escape');
  await count(page, 7);
  assert.equal(await page.evaluate(() => localStorage.getItem('dk_cmd_toggle_empty_cuts_enabled')), 'true');
});

test('Cmd is independent of feature hotkeys and keyboard navigation restores the baseline', async (t) => {
  const page = await setup(t, { dk_hotkeys_enabled: false });
  await select(page, 'type', true);
  await count(page, 2);
  await select(page, 'assignee');
  await count(page, 5);
  await select(page, 'assignee', true);
  await count(page, 2);
  await chip(page, 'assignee').locator('input').focus();
  await page.keyboard.press('ArrowLeft');
  await count(page, 7);
});

test('temporary visibility preserves redo and repeated activation toggles once per click', async (t) => {
  const page = await setup(t, { dk_show_empty_cut_sections: true });
  const card = page.locator('[data-task-id="open"]');
  await card.hover();
  await card.locator('input.checkbox').click();
  await page.keyboard.press('Control+KeyZ');
  await select(page, 'assignee', true);
  await count(page, 2);
  await select(page, 'assignee', true);
  await count(page, 5);
  await page.keyboard.press('Control+Shift+KeyZ');
  assert.equal((await readStoredBoard(page)).tasks.find((task) => task.id === 'open').status, 'Closed');
});

for (const [lang, help, title] of [['ru', 'Помощь', 'Пустые колонки по Cmd+клику'], ['en', 'Help', 'Toggle empty columns with Cmd-click']]) {
  test(`help documents the new gesture under cuts: ${lang}`, async (t) => {
    const page = await setup(t, { dk_lang: lang });
    await page.locator('.main-header__icon-btn--avatar').click();
    await page.locator('.user-menu__item', { hasText: help }).click();
    const section = page.locator('.help-modal section[aria-labelledby="help.cuts"]');
    assert.equal(await section.locator('.help-modal__title', { hasText: title }).count(), 1);
    assert.match(await section.textContent(), /Cmd/);
    assert.match(await section.textContent(), lang === 'ru' ? /сама настройка не меняется/ : /setting itself is unchanged/);
  });
}

test('new cuts switch fits mobile settings layout', async (t) => {
  const page = await setup(t, {}, { width: 390, height: 800, theme: 'dark' });
  await settings(page);
  const toggle = page.locator('#js-checkbox-cmd-toggle-empty-cuts');
  await toggle.scrollIntoViewIfNeeded();
  const label = page.locator('label[for="js-checkbox-cmd-toggle-empty-cuts"]');
  const labelBox = await label.boundingBox();
  const toggleBox = await toggle.boundingBox();
  assert.ok(labelBox.x >= 0 && toggleBox.x + toggleBox.width <= 390);
  assert.ok(labelBox.x + labelBox.width <= toggleBox.x);
  await page.screenshot({ path: '/tmp/oc-cmd-empty-settings-mobile.png' });
});


for (const baseline of [true, false]) {
  test(`disabled Cmd gesture always uses baseline=${baseline}`, async (t) => {
    const page = await setup(t, { dk_show_empty_cut_sections: baseline, dk_cmd_toggle_empty_cuts_enabled: false });
    await select(page, 'assignee', true);
    await count(page, baseline ? 5 : 2);
    await select(page, 'assignee', true);
    await count(page, baseline ? 5 : 2);
  });
}

test('Shift+C restores the configured mode after a temporary Cmd override', async (t) => {
  const page = await setup(t);
  await select(page, 'type', true);
  await count(page, 2);
  await page.keyboard.press('Shift+KeyC');
  await count(page, 5);
  assert.equal(await chip(page, 'assignee').locator('input').isChecked(), true);
});
