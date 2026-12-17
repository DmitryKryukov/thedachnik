import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { execFileSync, spawn } from 'node:child_process';
import { createServer as createNetServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const EMPTY_SECTION_KEY = 'empty:';

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../backend');

export const tagSectionKey = (tag) => `tag:${encodeURIComponent(tag.toLowerCase())}`;

export const typeSectionKey = (type) => `type:${encodeURIComponent(type.toLowerCase())}`;

export const assigneeSectionKey = (id) => `assignee:${encodeURIComponent(id)}`;

// Сидовые исполнители имеют фиксированные id — селекторы секций для них
// детерминированы; прочие имена резолвятся по справочнику сохранённой доски.
const SEED_ASSIGNEE_IDS = { ася: 'asya', влад: 'vlad', оля: 'olya', дима: 'dima' };

const TEST_CODE = '123456';

export async function assigneeSectionKeyByName(page, name) {
  const board = await readStoredBoard(page);
  const entity = (board.assignees ?? []).find((item) => item.name.toLowerCase() === String(name).toLowerCase());
  const id = entity?.id ?? SEED_ASSIGNEE_IDS[String(name).toLowerCase()];
  if (id === undefined) throw new Error(`Неизвестный исполнитель: ${name}`);
  return assigneeSectionKey(id);
}

// Значения задачи хранят id сущностей; для читаемости ассертов имена
// восстанавливаются по справочнику. Отсутствие поля остаётся undefined.
export async function storedAssigneeNames(page, taskId) {
  const board = await readStoredBoard(page);
  const task = board.tasks.find((item) => item.id === taskId);
  if (task === undefined || task.assignees === undefined) return undefined;
  return task.assignees.map((id) => board.assignees?.find((item) => item.id === id)?.name ?? id);
}

const freePort = () => new Promise((resolve) => {
  const probe = createNetServer();
  probe.listen(0, '127.0.0.1', () => {
    const { port } = probe.address();
    probe.close(() => resolve(port));
  });
});

const waitHealth = async (baseURL, timeoutMs = 30000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseURL}/up`);
      if (response.ok) return;
    } catch {
      // Сервер ещё поднимается.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('Laravel не поднялся за отведённое время');
};

// Laravel с файловым SQLite (уникальным на запуск), который тестирует
// реальный путь данных: cookie-сессии, PUT/GET снимков, миграция legacy.
export async function beginBackend() {
  const database = path.join(backendDir, 'database', `database.browser-${Date.now()}-${Math.random().toString(36).slice(2)}.sqlite`);
  // PHP берётся с PATH; на машинах с нестандартной установкой — PHP_BINARY.
  const php = process.env.PHP_BINARY ?? 'php';
  const env = {
    ...process.env,
    APP_ENV: 'testing',
    DB_CONNECTION: 'sqlite',
    DB_URL: '',
    DB_DATABASE: database,
    BCRYPT_ROUNDS: '4',
  };
  try {
    execFileSync(php, ['artisan', 'migrate:fresh', '--force'], { cwd: backendDir, env, stdio: 'pipe' });
  } catch (error) {
    throw new Error(`PHP/artisan недоступен для браузерных тестов: ${error.message}`);
  }
  const port = await freePort();
  // Дерево: `php artisan serve` поднимает дитя `php -S server.php`. Чтобы
  // close() не оставлял сирот, сервим в собственной группе процессов
  // (detached) и убиваем группу целиком: одного убитого artisan мало —
  // его `php -S` переживает родителя и висит вечно.
  // --no-reload обязателен: без него ServeCommand пропускает в дитя только
  // whitelist окружения и теряет DB_DATABASE — тесты уедут в dev-базу.
  const serve = spawn(php, ['artisan', 'serve', '--host=127.0.0.1', `--port=${port}`, '--no-reload'],
    { cwd: backendDir, env, stdio: 'ignore', detached: true });
  const backendURL = `http://127.0.0.1:${port}`;
  await waitHealth(backendURL);
  return {
    backendURL,
    startStdio: (secret) => spawn(php, ['artisan', 'mcp:serve'], {
      cwd: backendDir, env: { ...env, MCP_TOKEN: secret }, stdio: 'pipe',
    }),
    close: async () => {
      const exited = new Promise((resolve) => {
        serve.once('exit', resolve);
        setTimeout(resolve, 2000).unref?.();
      });
      const killGroup = (signal) => {
        if (serve.pid === undefined) return;
        try {
          process.kill(-serve.pid, signal);
        } catch {
          // Группа уже мертва.
        }
      };
      killGroup('SIGTERM');
      await exited;
      // Догоняем упрямых: группа может не умереть целиком за 2 секунды.
      killGroup('SIGKILL');
    },
  };
}

// Each test has its own Chromium process and ephemeral context. Reload keeps
// state, while subsequent tests cannot inherit cookies or localStorage.
export async function useTestPage(t, {
  baseURL, tasks = [], tracks = [], tags = [], settings = {}, theme = 'light', motion = false,
  width = 1440, height = 1000, username = 'Browser QA', hasTouch = false,
  readySelector = '.main-header', storage = 'board',
} = {}) {
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme, hasTouch });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, [], 'нет исключений React/браузера'));

  // Сессия тестового пользователя: контекстный request делит cookie-jar
  // со страницей, поэтому вход через API аутентифицирует и сам Chromium.
  // CSRF — честным танцем из продакшена: GET /api/csrf выдаёт XSRF-TOKEN
  // cookie, токен уходит в заголовке мутаций.
  const api = async (method, pathname, data) => {
    if (method !== 'GET') {
      await context.request.get(`${baseURL}api/csrf`);
    }
    const xsrf = (await context.cookies()).find((cookie) => cookie.name === 'XSRF-TOKEN');
    const headers = xsrf ? { 'X-XSRF-TOKEN': decodeURIComponent(xsrf.value) } : {};
    return context.request.fetch(`${baseURL}${pathname}`, { method, data, headers, failOnStatusCode: false });
  };
  const login = await api('POST', 'api/login', { name: username, code: TEST_CODE });
  if (login.status() === 422) {
    assert.equal((await api('POST', 'api/register', { name: username, code: TEST_CODE })).status(), 201, 'регистрация тестового пользователя');
  } else {
    assert.equal(login.status(), 200, 'вход тестового пользователя');
  }

  // Сервер стартует пустым; доска сеется локально в legacy-формате (v1/v2
  // или пара dk_tracks/tasks) — путь первого входа на пустом сервере
  // смигрирует её клиентским кодеком (имена исполнителей/тегов → сущности,
  // сид справочников) и зальёт наверх. Так сиды тестов остаются в том же
  // формате, что и раньше.
  assert.equal((await api('PUT', 'api/board', { version: 5, activeBoardId: '', boards: [] })).status(), 200, 'пустая доска на сервере');

  await page.addInitScript(({ settings, theme, motion, username, storage, tasks, tracks, tags }) => {
    if (localStorage.getItem('dk_browser_test_seeded')) return;
    localStorage.setItem('dk_browser_test_seeded', 'true');
    // Имя сессии — ключ скоупа кэша доски.
    localStorage.setItem('dk_user', JSON.stringify({ name: username }));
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
  }, { settings, theme, motion, username, storage, tasks, tracks, tags });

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

export async function beginServer() {
  // Сначала Laravel, чтобы Vite проксировал /api на поднятый artisan.
  const { backendURL, close, startStdio } = await beginBackend();
  process.env.BACKEND_URL = backendURL;
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false } });
  await server.listen();
  const baseURL = server.resolvedUrls.local[0];
  return { server, baseURL, closeBackend: close, startStdio };
}

export function createBrowserFixture(defaults = {}) {
  let server;
  let baseURL;
  let closeBackend;
  let startStdio;
  before(async () => {
    ({ server, baseURL, closeBackend, startStdio } = await beginServer());
  });
  after(async () => {
    await server?.close();
    await closeBackend?.();
  });
  return {
    startStdio: (secret) => startStdio(secret),
    setup: (t, options = {}) => useTestPage(t, {
      ...defaults, ...options,
      settings: { ...defaults.settings, ...options.settings },
      baseURL,
    }),
  };
}

export async function readStoredBoard(page) {
  // Кэш доски скоупится по имени сессии (dk_user) и хранит реестр v5 —
  // тестам нужно содержимое активной доски (контент без меты реестра).
  // Legacy-ключи остаются только у тестов миграции до первого подхвата.
  return page.evaluate(() => {
    const user = JSON.parse(localStorage.getItem('dk_user') ?? '{"name":"Browser QA"}');
    const scoped = localStorage.getItem(`dk_board:${user.name}`);
    if (scoped !== null) {
      const document = JSON.parse(scoped);
      if (Array.isArray(document.boards)) {
        return document.boards.find((entry) => entry.id === document.activeBoardId)
          ?? document.boards[0]
          ?? { tracks: [], tasks: [], tags: [], types: [], assignees: [], selections: [] };
      }
      return document;
    }
    return {
      version: 1,
      tracks: JSON.parse(localStorage.getItem('dk_tracks') ?? '[]'),
      tasks: JSON.parse(localStorage.getItem('tasks') ?? '[]'),
    };
  });
}

// Use for explicit reload scenarios: перезапись через API страницы — сервер
// авторитетен, локальная правка кэша пережила бы только офлайн.
export async function writeStoredBoard(page, patch) {
  const content = { tracks: [], tasks: [], tags: [], types: [], assignees: [], ...await readStoredBoard(page), ...patch };
  delete content.version;
  delete content.selections;
  const document = { version: 5, activeBoardId: 'legacy', boards: [{ id: 'legacy', name: 'Задачи', ...content, selections: [] }] };
  await page.evaluate(async (value) => {
    const entry = document.cookie.split('; ').find((item) => item.startsWith('XSRF-TOKEN='));
    const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
    if (entry) headers['X-XSRF-TOKEN'] = decodeURIComponent(entry.slice('XSRF-TOKEN='.length));
    const response = await fetch('/api/board', { method: 'PUT', credentials: 'same-origin', headers, body: JSON.stringify(value) });
    if (!response.ok) throw new Error(`writeStoredBoard: ${response.status}`);
  }, document);
}

/** Активный разрез из карты вида dk_board_view (null — ничего не сохранено). */
export async function readStoredCut(page) {
  return page.evaluate(() => {
    try {
      const raw = localStorage.getItem('dk_board_view');
      if (raw) {
        const map = JSON.parse(raw);
        const user = JSON.parse(localStorage.getItem('dk_user') ?? '{"name":"Browser QA"}');
        let activeId = null;
        const boardRaw = localStorage.getItem(`dk_board:${user.name}`) ?? localStorage.getItem('dk_board');
        if (boardRaw) {
          const parsed = JSON.parse(boardRaw);
          if (parsed && typeof parsed === 'object' && typeof parsed.activeBoardId === 'string') {
            activeId = parsed.activeBoardId;
          }
        }
        const entry = (activeId && map[activeId]) || Object.values(map)[0];
        if (entry && typeof entry.cut === 'string') return entry.cut;
      }
    } catch { /* повреждённая карта — legacy-фолбэк ниже */ }
    return localStorage.getItem('dk_cut');
  });
}

export async function sectionSelector(page, value) {
  const cut = await readStoredCut(page) ?? 'track';
  if (value === 'none') return `[data-section-id=${JSON.stringify(EMPTY_SECTION_KEY)}]`;
  if (cut === 'tag') return `[data-section-id=${JSON.stringify(tagSectionKey(value))}]`;
  if (cut === 'type') return `[data-section-id=${JSON.stringify(typeSectionKey(value))}]`;
  if (cut === 'assignee') return `[data-section-id=${JSON.stringify(await assigneeSectionKeyByName(page, value))}]`;
  return `[data-section-id=${JSON.stringify(value)}]`;
}

// Открывает каскад «Правка задач» в открытом меню шапки колонки (попап или
// контекстное меню) и кликает пункт: «Вырезать», «Копировать» или «Вставить».
export async function runTaskEdit(page, action) {
  await page.locator('.track-menu__item:has-text("Правка задач")').hover();
  const flyout = page.locator('.track-edit-menu');
  await flyout.waitFor();
  await flyout.locator(`.track-menu__item:has-text("${action}")`).click();
}

// Открывает каскад «Перенести задачи» в открытом меню шапки колонки и
// кликает колонку-цель по имени.
export async function runTaskMove(page, targetTitle) {
  await page.locator('.track-menu__item:has-text("Перенести задачи")').hover();
  const flyout = page.locator('.track-move-menu');
  await flyout.waitFor();
  await flyout.locator(`.track-menu__item:has-text("${targetTitle}")`).click();
}

/** Chromium сериализует HEX и OKLCH по-разному. Сравниваем фактический
 * цвет элемента с вычисленным значением заданного токена текущей темы. */
export async function themeColor(page, token) {
  return page.evaluate((name) => {
    const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    if (!CSS.supports('color', value)) throw new Error('Invalid theme color ' + name);
    const probe = document.createElement('span');
    probe.style.color = value;
    document.body.appendChild(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }, token);
}
