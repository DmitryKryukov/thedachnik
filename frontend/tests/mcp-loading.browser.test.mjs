import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture } from './helpers/browser.mjs';

const { setup } = createBrowserFixture({ motion: true, tracks: [{ id: 'A', name: 'A' }] });
const avatar = '.main-header__icon-btn--avatar';
const settings = '.user-menu__item:has-text("Настройки")';
const island = '.settings-floor--mcp';
const key = 'dk_mcp_tokens:Browser QA';
const first = { id: '1', name: 'Календарь', readOnly: true };
const second = { id: '2', name: 'Помощник', readOnly: true };

for (const theme of ['light', 'dark']) {
  test('Медленный ответ, блик и раскрытие острова (' + theme + ')', async (t) => {
    const page = await setup(t, { theme });
    page.setDefaultTimeout(6000);
    let deliver;
    const request = new Promise((resolve) => { deliver = resolve; });
    let requests = 0;
    await page.route('**/api/mcp-tokens', (route) => {
      requests++;
      deliver(route);
    });
    await page.locator(avatar).hover();
    await page.locator(settings).waitFor();
    assert.equal(requests, 1, 'Запрос начался ещё в меню');
    const panel = page.locator(island);
    await panel.evaluate((el) => {
      const opening = el.closest('.modal-wrapper');
      const observer = new MutationObserver(() => {
        if (opening.classList.contains('modal-wrapper--open')) {
          window.opened = performance.now();
          observer.disconnect();
        }
      });
      observer.observe(opening, { attributes: true, attributeFilter: ['class'] });
      el.addEventListener('animationstart', (event) => {
        if (event.animationName === 'mcp-expand' && !window.expanded) {
          window.expanded = performance.now();
          for (const animation of el.getAnimations({ subtree: true })) {
            animation.pause();
            animation.currentTime = 80;
          }
        }
      });
    });
    await page.locator(settings).click();
    const shimmer = panel.locator('.mcp-shimmer');
    assert.equal(await shimmer.textContent(), 'MCP-токены');
    assert.ok(await shimmer.evaluate((el) => {
      const style = getComputedStyle(el);
      return style.backgroundClip === 'text' && style.backgroundImage.includes('45deg');
    }));
    assert.equal(await panel.getByText(/Загрузка/).count(), 0);
    const height = () => panel.evaluate((el) => el.offsetHeight);
    assert.equal(await height(), 98);
    const tokens = theme === 'dark' ? [] : [first, second];
    await (await request).fulfill({ json: { tokens } });
    await shimmer.waitFor({ state: 'detached' });
    assert.equal(requests, 1);
    if (!tokens.length) {
      await panel.getByText('MCP-токенов нет').waitFor();
      assert.equal(await height(), 98);
      return;
    }
    await page.waitForFunction(() => window.expanded);
    assert.ok(await page.evaluate(() => window.expanded - window.opened >= 495));
    const middle = await height();
    assert.ok(middle > 98 && middle < 202, 'Высота растёт плавно');
    const heights = await panel.locator('li').evaluateAll((nodes) => nodes.map((el) => el.offsetHeight));
    assert.ok(heights[0] > 0 && heights[1] === 0, 'Вторая строка ждёт, пока раскроется первая');
    const delays = await panel.evaluate((el) => el.getAnimations({ subtree: true })
      .filter((a) => a.animationName === 'mcp-row-in').map((a) => a.effect.getTiming().delay));
    assert.ok(delays.length === 2 && delays[1] > delays[0]);
    await panel.evaluate((el) => el.getAnimations({ subtree: true }).forEach((a) => a.finish()));
    assert.equal(await height(), 202);
  });
}

test('Готовый ответ и кэш без ожидания, сверка меняет только нужные строки', async (t) => {
  const page = await setup(t);
  page.setDefaultTimeout(6500);
  let requests = 0;
  let reply;
  const pending = new Promise((resolve) => { reply = resolve; });
  await page.route('**/api/mcp-tokens', (route) => {
    if (++requests === 1) return route.fulfill({ json: { tokens: [{ ...first, secret: 'mcp_secret' }, second] } });
    reply(route);
  });
  await page.locator(avatar).hover();
  await page.waitForFunction((key) => !!localStorage.getItem(key), key);
  assert.equal(await page.evaluate((key) => localStorage.getItem(key).includes('mcp_secret'), key), false);
  const panel = page.locator(island);
  const checkReady = async () => {
    await page.locator(settings).click();
    assert.equal(await panel.getAttribute('aria-busy'), 'false');
    assert.deepEqual(await panel.locator('.mcp-token__name').allTextContents(), [first.name, second.name]);
    assert.equal(await panel.locator('[data-phase], .mcp-shimmer').count(), 0);
  };
  await checkReady();
  assert.equal(requests, 1);
  await page.reload();
  await page.locator(avatar).hover();
  await checkReady();
  assert.equal(requests, 2);
  const retained = await panel.getByText(second.name).elementHandle();
  await (await pending).fulfill({ json: { tokens: [second, { id: '3', name: 'План' }] } });
  await panel.getByText('План').waitFor();
  await panel.getByText(first.name).waitFor({ state: 'detached' });
  assert.ok(await retained.evaluate((el) => el.isConnected && !el.closest('li').dataset.phase));
  assert.deepEqual(await panel.locator('.mcp-token__name').allTextContents(), [second.name, 'План']);
});

test('Отзыв до ответа DELETE и восстановление при ошибке', async (t) => {
  const page = await setup(t);
  page.setDefaultTimeout(6500);
  let deliver;
  const request = new Promise((resolve) => { deliver = resolve; });
  await page.route('**/api/mcp-tokens**', (route) => {
    if (route.request().method() === 'DELETE') return deliver(route);
    return route.fulfill({ json: { tokens: [first, second] } });
  });
  await page.locator(avatar).hover();
  await page.locator(settings).click();
  const panel = page.locator(island);
  const target = panel.getByRole('listitem').first();
  await target.hover();
  await target.getByRole('button').click();
  await panel.evaluate((el) => {
    el.addEventListener('animationstart', (event) => {
      if (event.animationName === 'mcp-row-out') {
        window.exitEffect = getComputedStyle(event.target).animationName;
      }
    });
  });
  await page.getByRole('alertdialog').getByRole('button', { name: 'Отозвать', exact: true }).click();
  await panel.getByText(first.name).waitFor({ state: 'detached' });
  assert.equal(await page.evaluate(() => window.exitEffect), 'mcp-row-out');
  assert.equal(await panel.evaluate((el) => el.offsetHeight), 141);
  assert.equal(await panel.getByText('Выпустить токен').isEnabled(), true);
  assert.equal(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).tokens.length, key), 1);
  await (await request).fulfill({ status: 500, json: {} });
  await panel.getByRole('alert').waitFor();
  assert.deepEqual(await panel.locator('.mcp-token__name').allTextContents(), [first.name, second.name]);
});

for (const theme of ['light', 'dark']) {
  test('Разделитель пустого списка проявляется на месте (' + theme + ')', async (t) => {
    const page = await setup(t, { theme, settings: { [key]: JSON.stringify({ tokens: [first, second] }) } });
    page.setDefaultTimeout(6000);
    let deliver;
    const request = new Promise((resolve) => { deliver = resolve; });
    await page.route('**/api/mcp-tokens', (route) => deliver(route));
    await page.locator(avatar).hover();
    await page.locator(settings).click();
    const panel = page.locator(island);
    await panel.evaluate((el) => {
      el.addEventListener('transitionrun', (event) => {
        if (!event.target.matches('.mcp-gap .settings-divider') || event.propertyName !== 'opacity') return;
        const divider = event.target;
        const animations = el.getAnimations({ subtree: true });
        const measure = (time) => {
          for (const animation of animations) {
            animation.pause();
            animation.currentTime = time;
          }
          return {
            y: divider.getBoundingClientRect().top - el.getBoundingClientRect().top,
            opacity: Number(getComputedStyle(divider).opacity),
          };
        };
        window.dividerFrames = [measure(100), measure(265), measure(520)];
      });
    });
    await (await request).fulfill({ json: { tokens: [] } });
    const frames = await (await page.waitForFunction(() => window.dividerFrames)).jsonValue();
    assert.ok(frames.every(({ y }) => y === 47), 'Разделитель не пересекает заголовок');
    assert.equal(frames[0].opacity, 0);
    assert.ok(frames[1].opacity > 0 && frames[1].opacity < 1);
    assert.equal(frames[2].opacity, 1);
  });
}
