import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture } from './helpers/browser.mjs';

const { setup } = createBrowserFixture({
  tracks: [{ id: 'qa', name: 'QA' }],
  tasks: [{
    id: 'existing', title: 'Link test', description: 'Example', status: 'Open',
    createdAt: '2026-10-22T00:00:00Z', trackId: 'qa', tags: [],
  }],
  height: 1100,
});

for (const theme of ['light', 'dark']) {
  test(`Markdown: создание, редактирование и сохранение ссылки — ${theme}`, async (t) => {
    const page = await setup(t, { theme });
    page.setDefaultTimeout(10000);
    const task = page.locator('[data-task-id="existing"]');
    const modal = page.locator('.modal-wrapper--open .task-modal');
    const editor = modal.locator('.md-editor__styled[contenteditable="true"]');
    const url = page.locator('.md-link-balloon__form input[name="url"]');
    const link = editor.locator('a');

    await task.click();
    await editor.click();
    await editor.selectText();
    await page.waitForFunction(() => window.getSelection()?.toString() === 'Example');
    if (theme === 'light') await page.keyboard.press('Control+KeyK');
    else await modal.locator('.md-editor__tool[aria-label="Ссылка"]').click();
    await url.waitFor();
    assert.equal(await url.evaluate((el) => el === document.activeElement), true);
    await url.click();
    await url.fill('example.com');
    await url.press(theme === 'light' ? 'Enter' : 'Shift+Enter');
    await link.waitFor();
    assert.equal(await link.textContent(), 'Example');
    assert.equal(await link.getAttribute('href'), 'https://www.example.com');

    await link.click();
    await page.getByRole('button', { name: 'Изменить ссылку' }).click();
    assert.equal(await url.inputValue(), 'example.com');
    await url.fill('https://example.org');
    await page.locator('.md-link-balloon__save').click();
    await editor.locator('a[href="https://example.org"]').waitFor();
    await modal.locator('button[type="submit"]').click();
    await modal.waitFor({ state: 'hidden' });
    await task.click();
    await link.waitFor();
    assert.equal(await link.getAttribute('href'), 'https://example.org');
    assert.equal(await link.textContent(), 'Example');
  });
}

for (const theme of ['light', 'dark']) {
  test(`Markdown: вставка длинного адреса и текста ссылки — ${theme}`, async (t) => {
    const page = await setup(t, { theme });
    page.setDefaultTimeout(5000);
    await page.locator('[data-task-id="existing"]').click();
    const editor = page.locator('.modal-wrapper--open .md-editor__styled[contenteditable="true"]');
    await editor.click();
    await page.keyboard.press('Control+KeyK');
    const form = page.locator('.md-link-balloon__form');
    const href = 'https://example.org/' + 'long-path/'.repeat(12);
    const label = 'Длинный текст ссылки, который не помещается в поле целиком';
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    for (const [name, value] of [['url', href], ['text', label]]) {
      const input = form.locator(`input[name="${name}"]`);
      await input.click();
      await page.evaluate((text) => navigator.clipboard.writeText(text), value);
      await page.keyboard.press('ControlOrMeta+v');
      await page.waitForFunction((field) => field.scrollLeft > 0, await input.elementHandle());
      assert.equal(await input.inputValue(), value);
    }
    await form.locator('button[type="submit"]').click();
    const link = editor.locator('a');
    assert.equal(await link.textContent(), label);
    assert.equal(await link.getAttribute('href'), href);
  });
}

for (const theme of ['light', 'dark']) {
  test(`Markdown: вставка URL поверх выделенного текста — ${theme}`, async (t) => {
    const description = theme === 'light' ? 'Example' : '**Bold** and *italic*';
    const page = await setup(t, { theme, tasks: [{
      id: 'paste', title: 'Paste', description, status: 'Open',
      createdAt: '2026-10-22T00:00:00Z', trackId: 'qa', tags: [],
    }] });
    page.setDefaultTimeout(6000);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    const paste = async (value) => {
      await page.evaluate((text) => navigator.clipboard.writeText(text), value);
      await page.keyboard.press('ControlOrMeta+v');
    };
    const task = page.locator('[data-task-id="paste"]');
    await task.click();
    const modal = page.locator('.modal-wrapper--open .task-modal');
    const editor = modal.locator('.md-editor__styled[contenteditable="true"]');
    await editor.click();
    const original = await editor.innerText();
    await editor.selectText();
    await paste('https://example.org/path?q=1');
    const link = editor.locator('a[href="https://example.org/path?q=1"]');
    await link.waitFor();
    assert.equal(await link.innerText(), original);
    if (theme === 'dark') {
      assert.equal(await link.locator('strong').innerText(), 'Bold');
      assert.equal(await link.locator('em').innerText(), 'italic');
    }
    await page.keyboard.press('ControlOrMeta+z');
    await link.waitFor({ state: 'detached' });
    assert.equal(await editor.innerText(), original);
    await editor.selectText();
    await paste('обычный текст');
    assert.equal(await editor.innerText(), 'обычный текст');
  });
}

test('Markdown: вставка URL в исходнике оборачивает выделение', async (t) => {
  const page = await setup(t);
  page.setDefaultTimeout(7000);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.locator('[data-task-id="existing"]').click();
  const modal = page.locator('.modal-wrapper--open .task-modal');
  await modal.locator('.md-editor__styled').click();
  await modal.locator('.md-switch').click();
  const source = modal.locator('.cm-sourceView .cm-content');
  await source.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.evaluate(() => navigator.clipboard.writeText('https://example.org'));
  await page.keyboard.press('ControlOrMeta+v');
  assert.equal(await source.innerText(), '[Example](https://example.org)');
});

test('Markdown: адрес из text/uri-list применяется только к выделенной части', async (t) => {
  const page = await setup(t);
  page.setDefaultTimeout(7000);
  await page.locator('[data-task-id="existing"]').click();
  const editor = page.locator('.modal-wrapper--open .md-editor__styled[contenteditable="true"]');
  await editor.click();
  await editor.evaluate((root) => {
    const text = root.querySelector('[data-lexical-text]').firstChild;
    window.getSelection().setBaseAndExtent(text, 1, text, 4);
  });
  await page.waitForFunction(() => window.getSelection()?.toString() === 'xam');
  await editor.evaluate((root) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', 'Подпись страницы');
    clipboardData.setData('text/uri-list', 'https://example.org');
    root.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  });
  assert.equal(await editor.locator('a[href="https://example.org"]').textContent(), 'xam');
  assert.equal(await editor.innerText(), 'Example');
});

test('Markdown: копирование ссылки сохраняет фокус и повторяет прыжок без тоста', async (t) => {
  const page = await setup(t, { motion: true, tasks: [{
    id: 'copy', title: 'Копирование', description: '[Пример](example.org)',
    status: 'Open', createdAt: '2026-10-22T00:00:00Z', trackId: 'qa', tags: [],
  }] });
  page.setDefaultTimeout(8000);
  await page.evaluate(() => {
    window.writes = [];
    Object.defineProperty(navigator, 'clipboard', { value: {
      async writeText(text) { window.writes.push(text); },
    } });
  });
  await page.locator('[data-task-id="copy"]').click();
  await page.locator('.md-editor__styled[contenteditable="true"] a').click();
  const copy = page.getByRole('button', { name: 'Копировать ссылку' });
  const node = await copy.elementHandle();
  await copy.click();
  await page.waitForFunction((el) => el.getAnimations().some((anim) => anim.id === 'copy-bounce'), node);
  const state = await node.evaluate(async (el) => {
    const bounce = () => el.getAnimations().find((anim) => anim.id === 'copy-bounce');
    const first = bounce();
    first.pause();
    first.currentTime = 200;
    const y = new DOMMatrix(getComputedStyle(el).transform).m42;
    el.click();
    await new Promise(requestAnimationFrame);
    return { y, restarted: !!bounce() && bounce() !== first, focused: document.activeElement === el,
      writes: window.writes, toast: !!document.querySelector('.toast') };
  });
  assert.deepEqual(state, {
    y: -13, restarted: true, focused: true, toast: false,
    writes: ['https://www.example.org', 'https://www.example.org'],
  });
  await page.waitForFunction((el) => getComputedStyle(el.querySelector('.md-link-balloon__copy-icon-check')).opacity === '1', node);
  await page.waitForFunction((el) => getComputedStyle(el.querySelector('.md-link-balloon__copy-icon-copy')).opacity === '1', node);
  assert.ok(await copy.isVisible());
});
