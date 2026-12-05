import { chromium } from 'playwright';
import { createServer } from 'vite';
import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { writeFileSync } from 'node:fs';

let server;
let baseURL;

before(async () => {
  server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false } });
  await server.listen();
  baseURL = server.resolvedUrls.local[0];
});
after(async () => { await server?.close(); });

const tasks = [
  { id: 'e1', title: 'x', trackId: 'A', description: '', status: 'Open', createdAt: '2026-10-22T00:00:00Z' },
];

test('complete-on-move toggle screenshots', async () => {
  const errors = [];
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(({ tasks }) => {
    localStorage.setItem('dk_user', JSON.stringify({ name: 'QA', password: '123' }));
    localStorage.setItem('dk_is_authenticated', 'true');
    localStorage.setItem('dk_tracks', JSON.stringify([{ id: 'A', name: 'Релизы', color: 'blue' }, { id: 'B', name: 'Заметки', color: 'violet' }]));
    localStorage.setItem('tasks', JSON.stringify(tasks));
    localStorage.setItem('dk_motion_enabled', 'false');
  }, { tasks });
  await page.goto(baseURL, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-task-id]').first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(10, 10);

  // Тёмная тема + модалка правки с включённым тумблером.
  await page.evaluate(() => {
    document.documentElement.setAttribute('data-theme', 'dark');
    localStorage.setItem('dk_tracks', JSON.stringify([{ id: 'A', name: 'Релизы', color: 'blue', completeOnMove: true }, { id: 'B', name: 'Заметки', color: 'violet' }]));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('[data-task-id]').first().waitFor();
  await page.mouse.move(10, 10);
  await page.locator('[data-track-id="A"] .track__name').click();
  const modal = page.locator('.modal-wrapper--open');
  await modal.waitFor();
  await page.waitForTimeout(250);
  assert.equal(await modal.locator('#js-switch-track-edit-complete').isChecked(), true, 'edit switch on');
  await modal.screenshot({ path: 'tests/.shot-complete-edit-dark.png' });
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'detached' });

  // Тёмная тема + модалка создания.
  await page.locator('.track--new').click();
  await modal.waitFor();
  await page.waitForTimeout(250);
  assert.equal(await modal.locator('#js-switch-track-exclude').isChecked(), false, 'create switch off');
  await modal.screenshot({ path: 'tests/.shot-complete-create-dark.png' });
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'detached' });

  // Светлая тема: те же две модалки.
  await page.evaluate(() => {
    document.documentElement.setAttribute('data-theme', 'light');
  });
  await page.locator('[data-track-id="A"] .track__name').click();
  await modal.waitFor();
  await page.waitForTimeout(250);
  await modal.screenshot({ path: 'tests/.shot-complete-edit-light.png' });
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'detached' });

  await page.locator('.track--new').click();
  await modal.waitFor();
  await page.waitForTimeout(250);
  await modal.screenshot({ path: 'tests/.shot-complete-create-light.png' });
  await page.keyboard.press('Escape');

  // Помощь: скриншот групп «Разрезы» и «Автоматизация» (тёмная).
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await page.locator('.user-menu__button, [aria-label*="меню" i]').first().click();
  await page.waitForTimeout(300);
  const helpItem = page.locator('text=Справка').first();
  if (await helpItem.count()) {
    await helpItem.click();
    await page.waitForTimeout(400);
    const helpModal = page.locator('.modal-wrapper--open');
    await helpModal.screenshot({ path: 'tests/.shot-help-groups-dark.png' });
  }
  assert.deepEqual(errors, []);
  await browser.close();
  writeFileSync('tests/.shots-done', 'ok');
});
