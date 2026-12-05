import { chromium } from 'playwright';
import { createServer } from 'vite';
import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';

let server;
let baseURL;

before(async () => {
  server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false } });
  await server.listen();
  baseURL = server.resolvedUrls.local[0];
});
after(async () => { await server?.close(); });

const tasks = [
  { id: 'e1', title: 'из A', trackId: 'A', description: '', status: 'Open', createdAt: '2026-10-22T00:00:00Z', assignees: ['Ася'], tags: ['Релиз'] },
  { id: 'e2', title: 'из B', trackId: 'B', description: '', status: 'Open', createdAt: '2026-10-22T00:00:00Z', assignees: ['Оля'] },
];

test('debug test-20 flow', async () => {
  for (let run = 0; run < 5; run += 1) {
    const browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: 'light' });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(() => {
      const orig = localStorage.setItem.bind(localStorage);
      const log = [];
      window.__trackLog = log;
      localStorage.setItem = function (key, value) {
        if (key === 'dk_tracks') {
          log.push({ t: performance.now(), v: value.slice(0, 160) });
        }
        return orig(key, value);
      };
    });
    await page.addInitScript(({ tasks }) => {
      localStorage.setItem('dk_user', JSON.stringify({ name: 'Cuts QA', password: '123' }));
      localStorage.setItem('dk_is_authenticated', 'true');
      localStorage.setItem('dk_tracks', JSON.stringify([{ id: 'A', name: 'A', color: 'blue' }, { id: 'B', name: 'B', color: 'violet' }]));
      localStorage.setItem('tasks', JSON.stringify(tasks));
      localStorage.setItem('dk_theme', 'light');
      localStorage.setItem('dk_motion_enabled', 'false');
    }, { tasks });
    await page.goto(baseURL, { waitUntil: 'domcontentloaded' });
    await page.locator('[data-task-id]').first().waitFor();
    await page.evaluate(() => document.fonts.ready);

    await page.locator('[data-track-id="A"]').first().waitFor();
    await page.evaluate(() =>
      localStorage.setItem(
        'dk_tracks',
        JSON.stringify([{ id: 'A', name: 'A', color: 'blue', excludedFromCuts: true }, { id: 'B', name: 'B', color: 'violet' }]),
      ),
    );
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('[data-track-id="A"] [data-task-id]').first().waitFor();
    const flagBefore = await page.evaluate(() => JSON.parse(localStorage.getItem('dk_tracks')).find((x) => x.id === 'A')?.excludedFromCuts ?? 'ABSENT');
    if (flagBefore === 'ABSENT') {
      const writes = await page.evaluate(() => window.__trackLog.map((w) => ({ t: Math.round(w.t), v: w.v })));
      console.log(`run ${run}: WRITES:`, JSON.stringify(writes));
    }

    await page.locator('[data-track-id="A"] .track__name').click();
    const modal = page.locator('.modal-wrapper--open');
    await modal.waitFor();
    const checked = await modal.locator('.settings-switch:checked').count();
    const flag = await page.evaluate(() => JSON.parse(localStorage.getItem('dk_tracks')).find((x) => x.id === 'A').excludedFromCuts);
    if (checked !== 1) {
      const excl = await modal.locator('#js-switch-track-edit-exclude').isChecked().catch((e) => 'ERR');
      const html = await page.evaluate(() => {
        const el = document.querySelector('#js-switch-track-edit-exclude');
        return el ? el.outerHTML : 'NO SWITCH';
      });
      console.log(`run ${run}: checked=${checked} excl=${excl} before=${flagBefore} after=${flag} html=${html}`);
    } else {
      console.log(`run ${run}: OK (checked=1, before=${flagBefore} after=${flag})`);
    }
    assert.deepEqual(errors, []);
    await browser.close();
  }
});
