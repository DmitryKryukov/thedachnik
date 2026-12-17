import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture, themeColor } from './helpers/browser.mjs';

const { setup } = createBrowserFixture({ tracks: [{ id: 'A', name: 'A' }], tasks: [] });

for (const theme of ['light', 'dark']) {
  test(`MCP: форма видна с первого кадра и не меняет высоту при открытии (${theme})`, async (t) => {
    const page = await setup(t, { theme, motion: true });
    page.setDefaultTimeout(6000);
    await page.locator('.main-header__icon-btn--avatar').hover();
    await page.locator('.user-menu__item:has-text("Настройки")').click();
    const create = page.locator('.settings-floor--mcp').getByText('Выпустить токен');
    await create.hover();
    const open = () => create.evaluate(async (button) => {
      button.click();
      // Обычный waitFor пропустил бы кадры с пустой формой.
      await new Promise(requestAnimationFrame);
      const dialog = document.querySelector('.confirm-modal--open .confirm-modal__dialog');
      const input = dialog.querySelector('.token-form__input');
      const visibility = getComputedStyle(input).visibility;
      const height = dialog.offsetHeight;
      await new Promise(requestAnimationFrame);
      return { visibility, height, focused: document.activeElement === input };
    });
    const first = await open();
    assert.equal(first.visibility, 'visible');
    assert.equal(first.focused, true);
    const dialog = page.locator('.confirm-modal--open .confirm-modal__dialog');
    await dialog.getByLabel('Только чтение').uncheck();
    await dialog.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
    assert.ok(await dialog.evaluate((el) => el.offsetHeight) > first.height);
    await page.keyboard.press('Escape');
    assert.deepEqual(await open(), first);
  });

  test(`MCP: создание и отзыв токена в настройках (${theme})`, async (t) => {
    const accent = theme === 'light' ? 'blue' : 'orange';
    const page = await setup(t, { theme, settings: { dk_ui_color: accent } });
    page.setDefaultTimeout(5000);
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
        async writeText(text) { window.testCopied = text; },
      } });
    });
    await page.clock.setFixedTime(new Date(2026, 11, 17, 12));
    const tokens = [{ id: '1', name: 'Codex', createdAt: '2026-12-01', lastUsedAt: '2026-12-10T09:00:00' }];
    let failCreate = true;
    let failRevoke = true;
    await page.route('**/mcp-tokens**', async (route) => {
      const request = route.request();
      if (request.method() === 'POST') {
        if (failCreate) {
          failCreate = false;
          return route.fulfill({ status: 500, json: {} });
        }
        const token = { id: '2', ...request.postDataJSON() };
        tokens.unshift(token);
        return route.fulfill({ json: { token, secret: 'mcp_test_secret' } });
      }
      if (request.method() === 'DELETE') {
        if (failRevoke) {
          failRevoke = false;
          return route.fulfill({ status: 500, json: {} });
        }
        tokens.splice(tokens.findIndex((token) => request.url().endsWith('/' + token.id)), 1);
        return route.fulfill({ status: 204 });
      }
      return route.fulfill({ json: { tokens } });
    });
    await page.locator('.main-header__icon-btn--avatar').hover();
    await page.locator('.user-menu__item:has-text("Настройки")').click();
    const panel = page.locator('.settings-floor--mcp');
    const create = panel.getByText('Выпустить токен');
    const dialog = page.locator('.confirm-modal--open');
    const name = dialog.getByRole('textbox');
    await panel.getByText('Codex').waitFor();
    const bounds = await panel.boundingBox();
    const button = await create.boundingBox();
    assert.equal(button.x, bounds.x + 12);
    assert.equal(button.width, bounds.width - 24);
    assert.equal(button.height, 46);
    assert.equal(await panel.locator('.mcp-token__meta').textContent(), 'Бессрочно·Использовался 7 дней назад');
    await create.click();
    const overlay = dialog.locator('.confirm-modal__overlay');
    assert.deepEqual(await overlay.evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).backdropFilter]),
      ['rgb(0, 0, 0)', 'none']);
    const chip = dialog.locator('.token-form__chip').filter({ hasText: '30 дней' });
    const color = (locator) => locator.evaluate((el) => getComputedStyle(el).backgroundColor);
    assert.equal(await color(chip), await themeColor(page, '--chip-active'));
    assert.equal(await color(dialog.locator('.token-form__chip').first()), await themeColor(page, '--background-card'));
    assert.equal(await chip.evaluate((el) => getComputedStyle(el).color), await themeColor(page, '--foreground-body'));
    await name.fill('Черновик');
    await page.keyboard.press('Escape');
    await create.click();
    assert.equal(await name.inputValue(), '');
    await name.fill('Ассистент');
    assert.equal(await dialog.getByLabel('Только чтение').isChecked(), true);
    const scoped = dialog.getByRole('checkbox', { name: /^Только к доске «/ });
    const reading = dialog.getByLabel('Только чтение');
    assert.ok((await scoped.boundingBox()).y < (await reading.boundingBox()).y,
      'Ограничение по доске расположено выше режима чтения');
    await scoped.check();
    const close = dialog.locator('.confirm-modal__close');
    const closeIconSize = () => close.locator('svg').evaluate((icon) => {
      const { width, height } = icon.getBoundingClientRect();
      return [width, height];
    });
    assert.deepEqual(await closeIconSize(), [24, 24]);
    const issue = dialog.getByRole('button', { name: 'Выпустить', exact: true });
    await issue.click();
    await dialog.getByRole('alert').waitFor();
    assert.equal(await name.getAttribute('aria-invalid'), 'false');
    assert.equal(await name.evaluate((input) => input === document.activeElement), false);
    assert.equal(await name.inputValue(), 'Ассистент');
    await issue.click();
    const code = dialog.locator('.token-result__code');
    await code.waitFor();
    assert.equal(await code.textContent(), 'mcp_test_secret');
    assert.equal(await panel.getByText('mcp_test_secret').count(), 0);
    assert.equal(await dialog.getByRole('textbox').count(), 0);
    const copy = dialog.getByRole('button', { name: 'Скопировать' });
    assert.equal(await copy.evaluate((button) => document.activeElement === button), true);
    assert.equal(await color(copy), await themeColor(page, '--ui-' + accent));
    assert.equal(await color(code), 'rgba(0, 0, 0, 0)');
    const text = dialog.locator('.confirm-modal__title, .token-result__code, .token-result p, .token-copy');
    assert.ok(await text.evaluateAll((nodes) => nodes.length === 4
      && nodes.every((node) => getComputedStyle(node).textShadow === 'none')), 'Текст без тени');
    assert.deepEqual(await closeIconSize(), [24, 24], 'Крестик сохраняет размер после выпуска');
    await close.hover();
    assert.equal(await color(close), 'rgba(0, 0, 0, 0)');
    const card = dialog.locator('.confirm-modal__dialog');
    assert.deepEqual(await card.locator('.token-aurora canvas').boundingBox(), await card.boundingBox(),
      'Сияние доходит до нижнего края диалога');
    const framed = await card.evaluate((el) => {
      const layers = [el, ...el.querySelectorAll('.confirm-modal__close, .token-result__code, .button--primary')];
      const styles = layers.map((node) => getComputedStyle(node));
      styles.push(getComputedStyle(el.querySelector('.token-aurora'), '::after'));
      return styles.some((css) => css.boxShadow !== 'none' || css.borderStyle !== 'none' || css.outlineStyle !== 'none');
    });
    assert.equal(framed, false);
    const aurora = card.locator('.token-aurora');
    assert.equal(await aurora.evaluate((el) => getComputedStyle(el, '::after').mixBlendMode), 'overlay');
    assert.equal(await aurora.locator('canvas').evaluate((el) => getComputedStyle(el).maskImage), 'none');
    assert.ok(await card.locator('.token-stage__form, .token-submit').evaluateAll((nodes) =>
      nodes.length === 2 && nodes.every((el) => {
        const css = getComputedStyle(el);
        return css.visibility === 'hidden' && css.filter === 'none';
      })), 'Без анимаций форма и старая подпись кнопки скрыты сразу');
    assert.equal(await card.evaluate((el) => getComputedStyle(el).clipPath), 'inset(0px round 32px)');
    const webgl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'));
    if (webgl) {
      await aurora.locator('canvas[data-ready]').waitFor();
      assert.equal(await aurora.evaluate((el) => getComputedStyle(el).backgroundImage), 'none',
        'Под рабочим холстом нет второго цветного фона');
      const { x, y } = await card.boundingBox();
      // Изолируем полосу между шапкой и текстом, чтобы цвет кнопки не влиял на результат.
      const band = () => page.screenshot({ clip: { x: x + 16, y: y + 50, width: 388, height: 54 } });
      const before = await band();
      assert.ok(before.equals(await band()), 'При выключенной анимации звёзды и градиент неподвижны');
      await page.evaluate(() => { document.documentElement.dataset.uiColor = 'green'; });
      await page.evaluate(() => new Promise(requestAnimationFrame));
      assert.ok(!before.equals(await band()), 'При смене акцента перерисовывается и статичная аврора');
      await aurora.locator('canvas').evaluate((el) => el.dispatchEvent(new Event('webglcontextlost')));
    }
    const fallback = () => aurora.evaluate((el) => getComputedStyle(el).backgroundImage);
    const gradient = await fallback();
    assert.notEqual(gradient, 'none');
    assert.equal(await aurora.evaluate((el) => getComputedStyle(el).maskImage), 'none',
      'На запасном фоне нет постоянной маски');
    await page.evaluate(() => { document.documentElement.dataset.uiColor = 'violet'; });
    assert.notEqual(await fallback(), gradient, 'Запасной фон тоже следует за акцентом');
    await page.evaluate((color) => { document.documentElement.dataset.uiColor = color; }, accent);
    assert.equal(await dialog.locator('feDisplacementMap').count(), 0);
    await copy.click();
    await dialog.getByText('Токен скопирован').waitFor();
    assert.equal(await dialog.locator('.token-stage').evaluate((el) => getComputedStyle(el).filter), 'none');
    assert.equal(await dialog.locator('.confirm-modal__footer button').evaluate((el) =>
      el.getAnimations().some((anim) => anim.id === 'copy-bounce')), false);
    assert.equal(await page.evaluate(() => window.testCopied), 'mcp_test_secret');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.token-result__code').count(), 0);
    assert.equal(tokens[0].readOnly, true);
    assert.equal(tokens[0].boardIds.length, 1);
    assert.equal(tokens[0].expiresInDays, 30);
    const row = panel.getByRole('listitem').filter({ hasText: 'Ассистент' });
    const revoke = row.getByRole('button');
    await create.hover();
    const opacity = () => revoke.evaluate((button) => getComputedStyle(button).opacity);
    assert.equal(await opacity(), '0');
    await revoke.focus();
    assert.equal(await opacity(), '0');
    await page.locator('.tooltip--visible', { hasText: 'Отозвать' }).waitFor();
    await create.focus();
    await row.hover();
    assert.equal(await opacity(), '1');
    await page.setViewportSize({width:375,height:812});
    await create.hover();
    assert.equal(await opacity(), '0');
    await row.hover();
    assert.equal(await opacity(), '1');
    await revoke.click();
    await dialog.getByText('Отозвать', { exact: true }).click();
    await panel.getByRole('alert').waitFor();
    assert.equal(tokens.length, 2);
    await row.hover();
    await revoke.click();
    await dialog.getByText('Отозвать', { exact: true }).click();
    await row.waitFor({ state: 'detached' });
    assert.equal(tokens.length, 1);
    await create.click();
    await dialog.getByText('Только чтение').click();
    await scoped.check();
    await dialog.locator('#js-checkbox-mcp-bulk').check();
    await scoped.uncheck();
    await dialog.getByText(/Агент сможет удалить доску/).waitFor();
    if (theme === 'dark') await name.fill('   ');
    await issue.click();
    await code.waitFor();
    await page.evaluate(() => {
      navigator.clipboard.writeText = async () => { throw new Error('denied'); };
    });
    await copy.click();
    await dialog.getByRole('alert').waitFor();
    assert.equal(await page.evaluate(() => getSelection().toString()), 'mcp_test_secret');
    await dialog.locator('.confirm-modal__close').click();
    assert.equal(await page.locator('.token-result__code').count(), 0);
    await panel.getByRole('listitem').filter({ hasText: 'Новый токен' }).waitFor();
    assert.equal(tokens[0].name, 'Новый токен');
    assert.equal(tokens[0].boardIds, undefined);
    assert.equal(tokens[0].allowDestructive, true);
    assert.equal(tokens[0].readOnly, false);
  });
}

test('Выпуск через Laravel с четырьмя сроками, пустым именем и доступом к длинной доске', async (t) => {
  const page = await setup(t, { theme: 'dark' });
  page.setDefaultTimeout(8000);
  const board = await page.evaluate(async () => {
    const { apiGet, apiPut } = await import('/src/utils/api.ts');
    const doc = await apiGet('/board');
    const target = doc.boards.find((item) => item.id === doc.activeBoardId);
    target.name = 'План развития и распределения бюджета на следующий квартал';
    await apiPut('/board', doc);
    return { id: target.id, name: target.name };
  });
  await page.reload();
  await page.locator('.main-header__icon-btn--avatar').hover();
  await page.locator('.user-menu__item:has-text("Настройки")').click();
  const panel = page.locator('.settings-floor--mcp');
  const create = panel.getByText('Выпустить токен');
  const dialog = page.getByRole('dialog', { name: 'Токен', exact: true });
  const name = dialog.getByPlaceholder('Название токена');
  const scoped = dialog.getByRole('checkbox', { name: 'Только к доске «' + board.name + '»' });
  const issue = dialog.getByRole('button', { name: 'Выпустить', exact: true });
  for (const [days, label] of [[1, '1 день'], [30, '30 дней'], [90, '90 дней'], [365, '1 год']]) {
    await create.click();
    assert.equal(await name.inputValue(), '');
    assert.equal(await dialog.getByRole('radio', { name: '30 дней' }).isChecked(), true);
    assert.equal(await dialog.getByLabel('Только чтение').isChecked(), true);
    assert.equal(await scoped.isChecked(), false);
    assert.equal(await dialog.getByLabel('Разрешить опасные операции').isVisible(), false);
    await dialog.getByRole('radio', { name: label, exact: true }).check();
    const tokenName = days === 1 ? 'Новый токен' : 'Агент ' + days;
    if (days === 30) {
      await name.fill('а'.repeat(65));
      await issue.click();
      await dialog.getByText('Название слишком длинное').waitFor();
      assert.equal(await name.getAttribute('aria-invalid'), 'true');
      assert.equal(await name.evaluate((input) => input === document.activeElement), true);
    }
    if (days !== 1) await name.fill(tokenName);
    if (days === 365) {
      await page.setViewportSize({ width: 320, height: 568 });
      await dialog.getByLabel('Только чтение').uncheck();
      const bulk = dialog.getByLabel('Разрешить опасные операции');
      await bulk.check();
      await dialog.getByText(/Агент сможет удалить доску/).waitFor();
      await scoped.check();
      await dialog.getByText(/Удалить .*доску нельзя/).waitFor();
      await scoped.uncheck();
      assert.equal(await bulk.isChecked(), true, 'Снятие ограничения по доске сохраняет опасные операции');
      await scoped.check();
      assert.equal(await bulk.isChecked(), true, 'Возврат к одной доске тоже сохраняет выбор');
      const boardLabel = dialog.locator('.token-form__board');
      assert.equal(await boardLabel.textContent(), 'Только к доске «' + board.name + '»');
      assert.equal(await boardLabel.locator('.token-form__name').evaluate((el) =>
        el.scrollWidth > el.clientWidth && getComputedStyle(el).maskImage !== 'none'), true);
      assert.ok(await boardLabel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
      assert.ok(await dialog.locator('.token-form').evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
      assert.ok(await issue.evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight));
    }
    const response = page.waitForResponse((res) => res.url().endsWith('/api/mcp-tokens') && res.request().method() === 'POST');
    if (days === 1) await name.press('Enter');
    else await issue.click();
    const saved = await response;
    assert.equal(saved.status(), 201);
    const { token, secret } = await saved.json();
    assert.equal(token.name, tokenName);
    assert.equal(token.readOnly, days !== 365);
    assert.equal(token.allowDestructive, days === 365);
    assert.deepEqual(token.boardIds, days === 365 ? [board.id] : null);
    assert.ok(Math.abs(Date.parse(token.expiresAt) - Date.parse(token.createdAt) - days * 86400000) <= 1000);
    const result = dialog.getByRole('group', { name: 'Токен «' + tokenName + '»' });
    await result.waitFor();
    assert.ok(await result.locator('code').textContent() === secret);
    assert.ok(await result.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    if (days === 1) {
      const frame = await dialog.locator('.confirm-modal__dialog').boundingBox();
      assert.deepEqual([frame.width, frame.height], [420, 332]);
      assert.deepEqual(await result.locator('code').evaluate((el) => {
        const css = getComputedStyle(el);
        return [css.textAlign, css.fontSize, css.lineHeight, css.color];
      }), ['center', '18px', '28px', 'rgb(255, 255, 255)']);
    }
    if (days === 365) {
      await page.setViewportSize({ width: 320, height: 390 });
      assert.ok(await dialog.locator('.token-stage').evaluate((el) => el.scrollHeight <= el.clientHeight + 1),
        'Токен и предупреждение помещаются над кнопкой на маленьком экране');
    }
    assert.equal(await panel.locator('code').count(), 0);
    await dialog.locator('.confirm-modal__close').click();
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await page.locator('.token-result__code').count(), 0);
  }
});

async function openTokenForm(page) {
  page.setDefaultTimeout(8000);
  await page.route('**/api/mcp-tokens', (route) => route.fulfill({
    json: route.request().method() === 'POST'
      ? { token: { id: '12', name: 'MCP' }, secret: 'mcp_' + 'a'.repeat(64) }
      : { tokens: [] },
  }));
  await page.locator('.main-header__icon-btn--avatar').hover();
  await page.locator('.user-menu__item:has-text("Настройки")').click();
  await page.locator('.settings-floor--mcp').getByText('Выпустить токен').click();
  return page.locator('.confirm-modal--open .confirm-modal__dialog');
}

test('Аврора получает дополнительные цвета акцента в обеих темах', async (t) => {
  const page = await setup(t, { motion: false });
  if (!await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))) {
    return t.skip('WebGL 2 недоступен');
  }
  const dialog = await openTokenForm(page);
  await dialog.getByRole('button', { name: 'Выпустить', exact: true }).click();
  const surface = dialog.locator('.token-aurora canvas[data-ready]');
  for (const theme of ['light', 'dark']) {
    // Проверяем цвета, переданные шейдеру, без привязки к фазе движения волн.
    const palette = (color) => surface.evaluate(async (el, { theme, color }) => {
      document.documentElement.dataset.theme = theme;
      document.documentElement.dataset.uiColor = color;
      await new Promise(requestAnimationFrame);
      const gl = el.getContext('webgl2');
      const program = gl.getParameter(gl.CURRENT_PROGRAM);
      return [0, 1, 2].map((i) => {
        const stop = gl.getUniform(program, gl.getUniformLocation(program, 'palette[' + i + ']'));
        return Array.from(stop.slice(0, 3), (v) => Math.round(255 * v));
      });
    }, { theme, color });
    const edges = async (color) => {
      const [left, , right] = await palette(color);
      return [left, right];
    };
    assert.ok((await palette('gray')).every((rgb) => Math.max(...rgb) - Math.min(...rgb) <= 8), theme + ' · серебро');
    const [mint, lime, depth] = await palette('green');
    assert.ok(mint[1] > mint[2] && mint[2] > 130 && mint[0] < 50, theme + ' · мятный свет');
    assert.ok(lime[1] > lime[0] && lime[0] > lime[2], theme + ' · зелёный гребень');
    assert.ok(depth[2] > 200 && depth[0] > depth[1], theme + ' · фиолетовый фон');
    assert.ok((await edges('pink')).every(([r, g, b]) => r > 200 && g < 70 && b < 100), theme + ' · красный');
    assert.ok((await edges('cyan')).every(([r, g, b]) => g > b && b > 110 && r < 40), theme + ' · бирюзовый');
    assert.ok((await edges('blue')).every(([r, g, b]) => b > r && r > 70 && g < 70), theme + ' · фиолетовый');
    const [sky, blue] = await edges('violet');
    assert.ok(sky[2] > sky[1] && sky[1] > 150 && sky[0] < 50, theme + ' · голубой слева');
    assert.ok(blue[2] > 200 && blue[1] < 110 && blue[0] < 60, theme + ' · синий справа');
  }
});

test('Высота диалога плавно меняется при смене прав и показе секрета', async (t) => {
  const page = await setup(t, { motion: true });
  const dialog = await openTokenForm(page);
  // Останавливаем CSS-переходы в одном кадре, без зависимости от частоты экрана.
  const measure = (selector, target) => dialog.evaluate(async (el, { selector, target }) => {
    const height = () => el.getBoundingClientRect().height;
    await Promise.all(el.getAnimations().map((anim) => anim.finished));
    const start = height();
    const ready = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Нет перехода высоты ' + target)), 3000);
      const observe = (event) => {
        if (!event.target.matches(target) || event.propertyName !== 'grid-template-rows') return;
        clearTimeout(timer);
        el.removeEventListener('transitionrun', observe);
        resolve();
      };
      el.addEventListener('transitionrun', observe);
    });
    el.querySelector(selector).click();
    await ready;
    const animations = el.getAnimations({ subtree: true });
    const transitions = animations.filter((a) => a.transitionProperty === 'grid-template-rows');
    const exits = animations.filter((a) => a.animationName === 'token-step-out');
    const blurred = exits.map((anim) => {
      anim.pause();
      anim.currentTime = anim.effect.getTiming().duration * 0.4;
      const css = getComputedStyle(anim.effect.target);
      const fading = css.visibility === 'visible' && +css.opacity > 0 && +css.opacity < 1
        && css.filter.startsWith('blur(') && css.filter !== 'blur(0px)';
      anim.finish();
      return fading && anim.effect.target.className;
    });
    const ease = getComputedStyle(el).getPropertyValue('--ease-out-quint').trim();
    const matches = transitions.every((a) => getComputedStyle(a.effect.target).transitionTimingFunction.includes(ease));
    for (const anim of transitions) {
      anim.pause();
      const { delay, duration } = anim.effect.getTiming();
      anim.currentTime = delay + duration * 0.2;
    }
    const middle = height();
    for (const anim of transitions) anim.finish();
    return { start, middle, end: height(), matches, blurred };
  }, { selector, target });
  const expand = await measure('#js-checkbox-mcp-readonly', '.token-form__danger');
  assert.ok(expand.matches && expand.start < expand.middle && expand.middle < expand.end);
  const collapse = await measure('#js-checkbox-mcp-readonly', '.token-form__danger');
  assert.ok(collapse.matches && collapse.start > collapse.middle && collapse.middle > collapse.end);
  const canvas = dialog.locator('.token-aurora canvas');
  const webgl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'));
  if (webgl) await dialog.locator('canvas[data-ready]').waitFor({ state: 'attached' });
  const prepared = await canvas.elementHandle();
  assert.equal(await dialog.locator('.token-aurora').evaluate((el) => getComputedStyle(el).opacity), '0');
  const reveal = await measure('.confirm-modal__footer button', '.token-stage__result');
  assert.ok(await prepared.evaluate((el) => el.isConnected && el.parentElement.matches('.token-aurora--active')),
    'Первый шаг передаёт готовый холст второму');
  assert.ok(reveal.matches && reveal.start > reveal.middle && reveal.middle > reveal.end);
  assert.deepEqual(reveal.blurred.sort(), ['token-stage__form', 'token-submit'],
    'При выпуске поля и подпись «Выпустить» исчезают через размытие');
  await dialog.getByRole('button', { name: 'Скопировать' }).waitFor();
  await dialog.locator('form').waitFor({ state: 'hidden' });
  assert.ok(await dialog.locator('code').evaluate((code) => getComputedStyle(code).animationName === 'token-reveal'));
  const surface = dialog.locator('.token-aurora canvas');
  assert.ok(await surface.evaluate((el) => el.width * el.height <= 110000));
  await page.waitForFunction(() => document.querySelector('.token-stage--issued')?.style.filter === '');
  if (await surface.getAttribute('data-ready')) {
    // После перехода сами буквы неподвижны. Меняться должен фон за ними.
    const code = dialog.locator('code');
    await code.evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished)));
    const first = await code.screenshot();
    await page.waitForTimeout(250);
    assert.ok(!first.equals(await code.screenshot()), 'Сияние переливается за токеном');
  }
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { async writeText() {} } });
  });
  const action = dialog.locator('.confirm-modal__footer button');
  const jumped = await action.evaluate(async (el) => {
    el.click();
    await new Promise(requestAnimationFrame);
    const animation = el.getAnimations().find((anim) => anim.id === 'copy-bounce');
    if (!animation) return false;
    animation.pause();
    animation.currentTime = 200;
    const mid = new DOMMatrix(getComputedStyle(el).transform);
    animation.finish();
    return mid.m42 <= -12 && Math.abs(mid.b) < 0.05;
  });
  assert.ok(jumped);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.token-result__code').count(), 0);
  await page.locator('.token-aurora').waitFor({ state: 'detached' });
});

test('Волна поднимается от кнопки при выдаче и каждом успешном копировании токена', async (t) => {
  const page = await setup(t, { motion: true });
  const dialog = await openTokenForm(page);
  await dialog.getByRole('button', { name: 'Выпустить', exact: true }).click();
  await dialog.locator('code').waitFor();
  const settled = () => page.waitForFunction(() => document.querySelector('.token-stage--issued')?.style.filter === '');
  const band = dialog.locator('.token-aurora feFlood').first();
  await band.waitFor({ state: 'attached' });
  await settled();
  assert.ok(Number(await band.getAttribute('y')) < 0, 'При выдаче волна дошла до верхнего края текста');
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { value: {
      async writeText() { throw new Error('denied'); },
    } });
  });
  const copy = dialog.locator('footer button');
  await copy.click();
  await dialog.getByRole('alert').waitFor();
  assert.equal(await dialog.locator('.token-stage').evaluate((el) => el.style.filter), '', 'При отказе волны нет');

  await page.evaluate(() => { navigator.clipboard.writeText = async () => {}; });
  const result = await dialog.evaluate(async (el) => {
    const button = el.querySelector('footer button');
    const stage = el.querySelector('.token-stage');
    const canvas = el.querySelector('canvas');
    const card = canvas.getBoundingClientRect();
    const rect = button.getBoundingClientRect();
    const gl = canvas.dataset.ready && canvas.getContext('webgl2');
    const program = gl && gl.getParameter(gl.CURRENT_PROGRAM);
    const uniform = (name) => gl.getUniform(program, gl.getUniformLocation(program, name));
    const fromButton = () => {
      if (!gl) return true;
      const [x, y] = uniform('origin');
      return Math.abs(card.x + x * card.width - rect.x - rect.width / 2) < 1
        && Math.abs(card.y + y * card.height - rect.y - rect.height / 2) < 1;
    };
    const issuedFromButton = fromButton();
    const before = gl && uniform('time');
    const frame = () => new Promise(requestAnimationFrame);
    const positions = () => Array.from(el.querySelectorAll('feFlood[height]'), (band) => Number(band.getAttribute('y')));
    button.click();
    await frame();
    await frame();
    const filter = stage.style.filter;
    const start = positions().at(-1);
    const copiedFromButton = fromButton();
    await frame();
    await frame();
    const next = positions().at(-1);
    button.click();
    await frame();
    await frame();
    return {
      filter, start, next, replay: positions(),
      issuedFromButton, copiedFromButton,
      continuous: !gl || uniform('time') > before,
    };
  });
  assert.ok(result.issuedFromButton, 'При выдаче волна следует за кнопкой до конца изменения высоты');
  assert.ok(result.copiedFromButton && result.continuous, 'Копирование запускает волну от кнопки без перезапуска авроры');
  assert.ok(result.filter && result.next < result.start && result.replay.at(-2) < result.next,
    'При повторном клике предыдущая волна продолжает движение по тексту');
  assert.ok(result.replay.at(-1) > result.next, 'Новая волна идёт снизу');
  await settled();
  assert.equal(await dialog.locator('code').textContent(), 'mcp_' + 'a'.repeat(64));
});

test('Быстрое копирование добавляет волны к стартовой и не сбрасывает её радиус', async (t) => {
  const page = await setup(t, { motion: true });
  const dialog = await openTokenForm(page);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { async writeText() {} } });
  });
  // Фиксируем время до появления холста, чтобы сравнивать одни и те же
  // фазы даже при медленной компиляции шейдера.
  await page.clock.install();
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 500)));
  const press = () => dialog.locator('footer button').evaluate((button) => button.click());
  const sample = () => dialog.evaluate((el) => {
    const canvas = el.querySelector('canvas');
    const bands = el.querySelectorAll('feFlood[height]').length;
    if (!canvas.dataset.ready) return { bands };
    const gl = canvas.getContext('webgl2');
    const program = gl.getParameter(gl.CURRENT_PROGRAM);
    const read = (name) => gl.getUniform(program, gl.getUniformLocation(program, name));
    const radii = Array.from({ length: read('waveCount') }, (_, i) => read('radii[' + i + ']'));
    return { bands, radii };
  });
  await press();
  await dialog.locator('code').waitFor({ state: 'attached' });
  await page.clock.runFor(240);
  const issued = await sample();
  await press();
  await page.clock.runFor(160);
  const copied = await sample();
  await press();
  await page.clock.runFor(96);
  const repeated = await sample();
  assert.deepEqual([issued.bands, copied.bands, repeated.bands], [1, 2, 3]);
  if (issued.radii) {
    assert.deepEqual([issued.radii.length, copied.radii.length, repeated.radii.length], [1, 2, 3]);
    assert.ok(issued.radii[0] < copied.radii[0] && copied.radii[0] < repeated.radii[0]);
    assert.ok(repeated.radii[0] > repeated.radii[1] && repeated.radii[1] > repeated.radii[2]);
    await page.clock.runFor(560);
    assert.equal((await sample()).radii.length, 2, 'Уходит только стартовая волна');
  }
  await page.clock.runFor(1100);
  assert.equal((await sample()).radii?.length ?? 0, 0);
  assert.equal(await dialog.locator('.token-stage').evaluate((el) => el.style.filter), '');
});

test('Закрытый диалог не показывает секрет из запоздавшего ответа', async (t) => {
  const page = await setup(t);
  page.setDefaultTimeout(6000);
  const token = { id: '1', name: 'Отложенный' };
  let resolveRequest;
  const pending = new Promise((resolve) => { resolveRequest = resolve; });
  let issued = false;
  await page.route('**/api/mcp-tokens', (route) => {
    if (route.request().method() === 'POST') {
      resolveRequest(route);
      return;
    }
    return route.fulfill({ json: { tokens: issued ? [token] : [] } });
  });
  await page.locator('.main-header__icon-btn--avatar').hover();
  await page.locator('.user-menu__item:has-text("Настройки")').click();
  const panel = page.locator('.settings-floor--mcp');
  const create = panel.getByText('Выпустить токен');
  const modal = page.getByRole('dialog', { name: 'Токен', exact: true });
  await create.click();
  await modal.getByRole('button', { name: 'Выпустить' }).click();
  const route = await pending;
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'hidden' });
  issued = true;
  await route.fulfill({ status: 201, json: { token, secret: 'mcp_late_test' } });
  await panel.getByText(token.name, { exact: true }).waitFor();
  assert.equal(await page.getByText('mcp_late_test').count(), 0);
  await create.click();
  await modal.getByPlaceholder('Название токена').waitFor();
  assert.equal(await modal.locator('code').count(), 0);
});

for (const theme of ['light', 'dark']) {
  test(`MCP: остров с правами, фейдом и переходом к пустому состоянию (${theme})`, async (t) => {
    const page = await setup(t, { theme });
    page.setDefaultTimeout(6000);
    await page.clock.setFixedTime(new Date(2026, 11, 17, 12));
    const name = 'Название фейдится, если не помещается';
    const tokens = [
      { id: '1', name: 'Название токена', readOnly: true, allowDestructive: false, boardIds: ['a'],
        expiresAt: '2026-12-17T22:00:00', lastUsedAt: null },
      { id: '2', name, readOnly: false, allowDestructive: true, boardIds: ['a'],
        expiresAt: '2027-12-16T22:00:00', lastUsedAt: '2026-12-15T17:00:00' },
    ];
    await page.route('**/mcp-tokens**', (route) => {
      if (route.request().method() === 'DELETE') {
        const id = route.request().url().split('/').at(-1);
        assert.equal(id, tokens.shift().id);
        return route.fulfill({ status: 204 });
      }
      return route.fulfill({ json: { tokens } });
    });
    await page.locator('.main-header__icon-btn--avatar').hover();
    await page.locator('.user-menu__item:has-text("Настройки")').click();
    const panel = page.locator('.settings-floor--mcp');
    const rows = panel.getByRole('listitem');
    await rows.last().waitFor();
    const close = page.locator('.modal--settings .modal__close');
    const closeBackground = () => close.evaluate((el) => getComputedStyle(el).backgroundColor);
    await page.waitForFunction(() => document.activeElement?.matches('.settings-modal .modal-footer button'));
    assert.equal(await closeBackground(), 'rgba(0, 0, 0, 0)');
    await close.hover();
    assert.equal(await closeBackground(), await themeColor(page, '--background-card'));
    await panel.hover();
    assert.equal(await closeBackground(), 'rgba(0, 0, 0, 0)');
    await page.keyboard.press('Tab');
    assert.ok(await close.evaluate((el) => el === document.activeElement));
    assert.equal(await closeBackground(), await themeColor(page, '--background-card'));
    assert.equal(await rows.count(), 2);
    const rect = await panel.boundingBox();
    assert.equal(rect.width, 560);
    assert.equal(rect.height, 202);
    assert.equal((await panel.locator('.settings-divider').first().boundingBox()).x - rect.x, 48);
    assert.deepEqual(await panel.locator('.mcp-token__meta').allTextContents(), [
      'До 17 дек·Не использовался', 'До 16 дек 2027·Использовался 2 дня назад',
    ]);
    const first = rows.first();
    const second = rows.last();
    const danger = 'Разрешены опасные операции';
    assert.equal(await first.locator('.mcp-token__status--danger').count(), 0);
    assert.equal(await first.getByLabel(danger).count(), 0);
    const warning = second.locator('.mcp-token__status--danger');
    assert.equal(await warning.getAttribute('aria-label'), danger);
    assert.equal(await panel.getByLabel(danger).count(), 1);
    await warning.hover();
    await page.locator('.tooltip--visible', { hasText: danger }).waitFor();
    const offsets = await panel.locator('.mcp-token__status').evaluateAll((icons) =>
      icons.map((icon) => icon.getBoundingClientRect().top -
        icon.closest('.mcp-token__title').querySelector('.mcp-token__name').getBoundingClientRect().top));
    assert.deepEqual(offsets, [-1, -1, -1, -1]);
    const star = panel.locator('.mcp-token__star').first();
    assert.equal(await star.evaluate((el) => getComputedStyle(el).backgroundColor),
      await themeColor(page, '--accent-primary'));
    // Ошибка пути к SVG может вернуть HTML приложения с кодом 200.
    // Проверяем декодирование обеих звёзд, статусов и плюса в самих стилях.
    const sizes = await panel.evaluate((el) => {
      const icons = el.querySelectorAll('.mcp-token__star, .mcp-token__status, .mcp-create');
      return Promise.all([...icons].map(async (icon) => {
        const pseudo = icon.matches('.mcp-token__star') ? null : '::before';
        const image = new Image();
        image.src = getComputedStyle(icon, pseudo).maskImage.slice(5, -2);
        await image.decode();
        return [image.naturalWidth, image.naturalHeight];
      }));
    });
    assert.deepEqual(sizes, [[28, 28], [16, 16], [16, 16], [28, 28], [16, 16], [16, 16], [20, 20]]);
    await first.getByLabel('Только чтение').focus();
    await page.locator('.tooltip--visible', { hasText: 'Только чтение' }).waitFor();
    await warning.focus();
    await page.locator('.tooltip--visible', { hasText: danger }).waitFor();
    const nameLabel = second.locator('.mcp-token__name');
    assert.equal(await nameLabel.getAttribute('title'), null);
    await page.setViewportSize({ width: 320, height: 568 });
    await second.locator('.mcp-token__name--fade').waitFor();
    assert.equal(await nameLabel.getAttribute('title'), name);
    assert.ok(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth));
    const marker = await second.getByLabel('Только одна доска').boundingBox();
    const revoke = await second.getByRole('button').boundingBox();
    assert.ok(marker.x + marker.width <= revoke.x);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await second.locator('.mcp-token__name--fade').waitFor({ state: 'detached' });
    for (const label of ['Название токена', name]) {
      await first.hover();
      await first.getByRole('button', { name: 'Отозвать · ' + label }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Отозвать', exact: true }).click();
      await panel.getByText(label, { exact: true }).waitFor({ state: 'detached' });
    }
    await panel.getByText('MCP-токенов нет').waitFor();
    assert.equal((await panel.boundingBox()).height, 98);
    assert.equal((await panel.locator('.settings-divider').boundingBox()).x - rect.x, 12);
    await page.locator('.settings-chip--lang').last().click();
    await panel.getByText('No MCP tokens').waitFor();
    await panel.getByRole('button', { name: 'Issue token' }).click();
    await page.getByPlaceholder('Token name').waitFor();
  });
}

test('MCP: на сенсорном экране корзина появляется после касания строки', async (t) => {
  const page = await setup(t, { width: 375, height: 812, hasTouch: true });
  page.setDefaultTimeout(6000);
  await page.route('**/api/mcp-tokens', (route) => route.fulfill({
    json: { tokens: [
      { id: '1', name: 'Агент', readOnly: false, allowDestructive: false },
      { id: '2', name: 'Помощник', readOnly: false, allowDestructive: false },
    ] },
  }));
  await page.locator('.main-header__icon-btn--avatar').hover();
  await page.locator('.user-menu__item:has-text("Настройки")').click();
  const panel = page.locator('.settings-floor--mcp');
  const revoke = panel.getByRole('button', { name: 'Отозвать · Агент' });
  await revoke.waitFor({ state: 'attached' });
  const opacities = () => panel.locator('.mcp-token__revoke').evaluateAll((buttons) =>
    buttons.map((el) => getComputedStyle(el).opacity));
  assert.deepEqual(await opacities(), ['0', '0']);
  assert.equal(await panel.locator('.mcp-token__status--danger').count(), 0);
  await panel.getByText('Помощник', { exact: true }).tap();
  assert.deepEqual(await opacities(), ['0', '1']);
  await panel.getByText('Агент', { exact: true }).tap();
  assert.deepEqual(await opacities(), ['1', '0']);
  await revoke.tap();
  await page.getByRole('alertdialog', { name: 'Отозвать токен?' }).waitFor();
});
