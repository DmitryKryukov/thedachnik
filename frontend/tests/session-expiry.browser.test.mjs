import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture } from './helpers/browser.mjs';

// Истёкшая сессия: 401 из API централизованно возвращает на экран входа —
// тост «Сессия истекла» поверх AuthScreen, без дубля тоста «изменения могут
// не сохраниться» с доски; boot-проверка 401 тоста не даёт.
const { setup } = createBrowserFixture({
  username: 'Session QA',
  readySelector: '.main-header',
  tracks: [{ id: 'A', name: 'Огород' }],
  tasks: [{
    id: 't1', title: 'Полить', trackId: 'A', description: '', status: 'Open',
    createdAt: '2026-11-01T00:00:00Z',
  }],
});

// Убиваем серверную сессию за спиной страницы: контекстный request делит
// cookie-jar со страницей, logout инвалидирует сессию на сервере, но cookie
// остаётся — следующий запрос приложения получит 401.
async function killServerSession(page) {
  const origin = new URL('/', page.url()).origin;
  const context = page.context();
  await context.request.get(`${origin}/api/csrf`);
  const xsrf = (await context.cookies()).find((cookie) => cookie.name === 'XSRF-TOKEN');
  const headers = xsrf ? { 'X-XSRF-TOKEN': decodeURIComponent(xsrf.value) } : {};
  const response = await context.request
    .fetch(`${origin}/api/logout`, { method: 'POST', headers, failOnStatusCode: false });
  assert.ok(response.status() < 500, 'logout прошёл');
}

// Любая правка доски уводит снимок в PUT /api/board (дебаунс 500ms) —
// создаём трек через модалку, как это делает пользователь.
async function triggerBoardSync(page) {
  await page.locator('.track--new').click();
  const modal = page.locator('.modal-wrapper--open');
  await modal.waitFor();
  await modal.locator('.input--track').fill('Грядка');
  await modal.locator('button[type="submit"]').click();
}

test('протухшая сессия при правке: экран входа и тост «Сессия истекла», без тоста доски', async (t) => {
  const page = await setup(t);
  await killServerSession(page);
  await triggerBoardSync(page);
  await page.locator('.toast', { hasText: 'Сессия истекла' }).waitFor();
  await page.locator('.auth-form').first().waitFor();
  assert.equal(await page.locator('.board-storage-warning').count(), 0,
    'баннер «изменения могут не сохраниться» не показывается');
  assert.equal(await page.locator('.toast', { hasText: 'Что-то пошло не так' }).count(), 0,
    'тост доски при 401 не дублирует ситуацию');
});

test('перезагрузка с протухшей сессией: экран входа без тоста «Сессия истекла»', async (t) => {
  const page = await setup(t);
  await killServerSession(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.auth-form').first().waitFor();
  assert.equal(await page.locator('.toast').count(), 0,
    'boot-проверка 401 не показывает тост про истёкшую сессию');
});
