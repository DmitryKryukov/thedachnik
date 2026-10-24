import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

export const EMPTY_SECTION_KEY = 'empty:';
export const tagSectionKey = (tag) => `tag:${encodeURIComponent(tag.toLowerCase())}`;

export async function beginServer() {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false } });
  await server.listen();
  return { server, baseURL: server.resolvedUrls.local[0] };
}

// Each test has its own Chromium process and ephemeral context. Reload keeps
// state, while subsequent tests cannot inherit cookies or localStorage.
export async function useTestPage(t, {
  baseURL, tasks = [], tracks = [], tags = [], settings = {}, theme = 'light', motion = false,
  width = 1440, height = 1000, username = 'Browser QA',
  readySelector = '.main-header', storage = 'board',
} = {}) {
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, [], 'нет исключений React/браузера'));
  await page.addInitScript(({ tasks, tracks, tags, settings, theme, motion, username, storage }) => {
    if (localStorage.getItem('dk_browser_test_seeded')) return;
    localStorage.setItem('dk_browser_test_seeded', 'true');
    localStorage.setItem('dk_user', JSON.stringify({ name: username, password: '123' }));
    localStorage.setItem('dk_is_authenticated', 'true');
    localStorage.setItem('dk_lang', 'ru');
    if (storage === 'legacy') {
      localStorage.setItem('dk_tracks', JSON.stringify(tracks));
      localStorage.setItem('tasks', JSON.stringify(tasks));
    } else if (tags.length) {
      localStorage.setItem('dk_board', JSON.stringify({ version: 2, tracks, tasks, tags }));
    } else {
      localStorage.setItem('dk_board', JSON.stringify({ version: 1, tracks, tasks }));
    }
    localStorage.setItem('dk_theme', theme);
    localStorage.setItem('dk_motion_enabled', String(motion));
    for (const [key, value] of Object.entries(settings)) localStorage.setItem(key, String(value));
  }, { tasks, tracks, tags, settings, theme, motion, username, storage });
  try {
    await page.goto(baseURL, { waitUntil: 'domcontentloaded', timeout: 10000 });
  } catch (error) {
    if (error.name !== 'TimeoutError') throw error;
    t.diagnostic('Однократный повтор начальной навигации после таймаута Chromium');
    await page.goto(baseURL, { waitUntil: 'domcontentloaded' });
  }
  if (readySelector) await page.locator(readySelector).first().waitFor();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  return page;
}

export function createBrowserFixture(defaults = {}) {
  let server;
  let baseURL;
  before(async () => {
    ({ server, baseURL } = await beginServer());
  });
  after(async () => { await server?.close(); });
  return {
    setup: (t, options = {}) => useTestPage(t, {
      ...defaults, ...options,
      settings: { ...defaults.settings, ...options.settings },
      baseURL,
    }),
  };
}

export async function readStoredBoard(page) {
  return page.evaluate(() => {
    const current = localStorage.getItem('dk_board');
    return current !== null ? JSON.parse(current) : {
      version: 1,
      tracks: JSON.parse(localStorage.getItem('dk_tracks') ?? '[]'),
      tasks: JSON.parse(localStorage.getItem('tasks') ?? '[]'),
    };
  });
}

// Use for explicit reload scenarios. App writes only the canonical board key;
// mutating legacy keys after migration would leave the current board intact.
export async function writeStoredBoard(page, patch) {
  const board = { ...await readStoredBoard(page), ...patch, version: 1 };
  await page.evaluate((value) => localStorage.setItem('dk_board', JSON.stringify(value)), board);
}

export async function sectionSelector(page, value) {
  const cut = await page.evaluate(() => localStorage.getItem('dk_cut') ?? 'track');
  const key = value === 'none' ? EMPTY_SECTION_KEY : cut === 'tag' ? tagSectionKey(value) : value;
  return `[data-section-id=${JSON.stringify(key)}]`;
}
