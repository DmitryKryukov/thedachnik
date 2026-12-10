import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture, readStoredBoard } from './helpers/browser.mjs';

// Deep links досок и задач (задача 16): URL строится из серверных ключей
// (`CODE-N`), слаги игнорируются при резолве и тихо канонизируются. Модалка
// задачи держит адрес (клик — push, закрытие — назад), прямой заход открывает
// её без анимации появления.

const task = (id, title) => ({ id, title, trackId: 'A', description: '', status: 'Open',
  createdAt: '2026-10-20T00:00:00Z' });

const { setup: createPage } = createBrowserFixture({
  selections: [],
  tracks: [{ id: 'A', name: 'Огород' }],
  tasks: [task('first', 'First task'), task('second', 'Second task')],
});

async function setup(t, options) {
  const page = await createPage(t, options);
  page.setDefaultTimeout(10000);
  return page;
}

// Сервер — владелец ключей: они появляются в документе после бэкфилла/PUT.
async function serverBoard(page) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const document = await page.evaluate(async () => {
      const response = await fetch('/api/board', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
      return response.json();
    });
    const board = document.boards?.[0];
    if (board?.key && board.tasks.every((item) => item.key)) {
      return {
        key: board.key,
        name: board.name,
        tasks: board.tasks.map((item) => ({ id: item.id, key: item.key, title: item.title, archived: item.archived })),
      };
    }
    await page.waitForTimeout(150);
  }
  throw new Error('сервер не проставил ключи deep links');
}

const origin = (page) => new URL(page.url()).origin;
const address = (page, key) => `${origin(page)}/${key}`;

// Модалка задачи на экране и её адресная строка.
async function openTaskModal(page, id) {
  await page.locator(`[data-task-id="${id}"]`).click();
  await page.locator('.modal-wrapper--open .task-modal').waitFor();
}

test('прямой заход по deep link: модалка без анимации появления и фокус в поле', async (t) => {
  // Анимация должна быть включена: в редьюс-моушн все переходы и так мгновенны.
  const page = await setup(t, { motion: true });
  const board = await serverBoard(page);
  const first = board.tasks.find((item) => item.id === 'first');
  // Слаг ничего не значит: резолв идёт только по ключу, адрес канонизируется.
  await page.goto(address(page, `${board.key}-any-slug/${first.key}-staryj-slug`), { waitUntil: 'domcontentloaded' });
  await page.locator('.modal-wrapper--open .task-modal').waitFor();

  // Без анимации появления: гасятся и слайд, и оверлей (AC-005).
  assert.equal(await page.locator('.modal-wrapper--open .modal').evaluate((el) => getComputedStyle(el).transitionDuration), '0s');
  assert.equal(await page.locator('.modal-wrapper--open .modal-wrapper__overlay').evaluate((el) => getComputedStyle(el).transitionDuration), '0s');
  // Фокус остаётся в первом поле, как и при обычном открытии задачи.
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('input--title')), true);

  // Адрес канонизируется: ключ и слаг из имени задачи.
  await page.waitForFunction(() => /-[a-z0-9-]+$/.test(window.location.pathname));
  assert.ok(page.url().includes(`${board.key}-`), `адрес доски каноничен: ${page.url()}`);
  assert.ok(page.url().includes(`${first.key}-first-task`), `слаг задачи из названия: ${page.url()}`);
});

test('клик открывает задачу с анимацией и push-адресом, крестик возвращает на доску', async (t) => {
  const page = await setup(t, { motion: true });
  const board = await serverBoard(page);
  const canonicalBoardUrl = page.url();
  await page.waitForFunction(() => window.location.pathname.length > 1);

  await openTaskModal(page, 'second');
  // Обычное открытие из приложения — с штатной анимацией слайда.
  assert.equal(await page.locator('.modal-wrapper--open .modal').evaluate((el) => getComputedStyle(el).transitionDuration), '0.45s');
  const second = board.tasks.find((item) => item.id === 'second');
  assert.ok(page.url().includes(`${second.key}-second-task`), `push адреса задачи: ${page.url()}`);
  const taskUrl = page.url();

  await page.locator('.modal-wrapper--open .modal__close').click();
  await page.locator('.modal-wrapper--open .task-modal').waitFor({ state: 'detached' });
  // Клик внутри приложения — закрытие идёт назад по истории.
  assert.equal(page.url(), canonicalBoardUrl, 'адрес вернулся на доску');

  // Forward снова открывает задачу (Back/Forward работают полностью).
  await page.goForward();
  await page.locator('.modal-wrapper--open .task-modal').waitFor();
  assert.equal(page.url(), taskUrl);
});

test('Back закрывает модалку задачи молча: без тостов и без новой истории', async (t) => {
  const page = await setup(t);
  const board = await serverBoard(page);
  await page.waitForFunction(() => window.location.pathname.length > 1);
  await openTaskModal(page, 'first');
  await page.locator('.modal-wrapper--open .task-modal').waitFor();

  await page.goBack();
  await page.locator('.modal-wrapper--open .task-modal').waitFor({ state: 'detached' });
  assert.ok(page.url().includes(`${board.key}-`), `адрес доски: ${page.url()}`);
  assert.equal(await page.locator('.toast').count(), 0, 'закрытие по Back не рождает тостов');
});

test('адрес доски держит доску, корень превращается в её адрес', async (t) => {
  const page = await setup(t);
  const board = await serverBoard(page);

  await page.goto(address(page, board.key), { waitUntil: 'domcontentloaded' });
  await page.locator('.main-header').waitFor();
  assert.equal(await page.locator('.modal-wrapper--open .task-modal').count(), 0, 'модалка задачи не открыта');
  await page.waitForFunction(() => window.location.pathname !== '/');
  const path = new URL(page.url()).pathname;
  assert.ok(path.startsWith(`/${board.key}-`), `канонический адрес доски: ${path}`);

  // Корень работает и редиректит на доску.
  await page.goto(`${origin(page)}/`, { waitUntil: 'domcontentloaded' });
  await page.locator('.main-header').waitFor();
  await page.waitForFunction(() => window.location.pathname !== '/');
  assert.ok(new URL(page.url()).pathname.startsWith(`/${board.key}-`), `корень → доска: ${page.url()}`);
});

test('переименование задачи канонизирует слаг, старый адрес продолжает работать', async (t) => {
  const page = await setup(t);
  const board = await serverBoard(page);
  const canonicalBoardUrl = page.url();
  await page.waitForFunction(() => window.location.pathname.length > 1);
  const first = board.tasks.find((item) => item.id === 'first');

  await openTaskModal(page, 'first');
  await page.locator('.input--title').fill('Renamed task');
  // «Сохранить и остаться»: модалка остаётся открытой, её адрес догоняет слаг.
  await page.keyboard.press('Meta+Shift+S');
  await page.waitForFunction((key) => window.location.pathname.includes(`${key}-renamed-task`), first.key);
  assert.ok(page.url().includes(`${first.key}-renamed-task`), `слаг обновился: ${page.url()}`);

  await page.locator('.modal-wrapper--open .modal__close').click();
  await page.locator('.modal-wrapper--open .task-modal').waitFor({ state: 'detached' });
  assert.equal(page.url(), canonicalBoardUrl);

  // Старый слаг жив: резолв идёт по ключу, адрес заменяется на канонический.
  await page.goto(address(page, `${board.key}-slug/${first.key}-first-task`), { waitUntil: 'domcontentloaded' });
  await page.locator('.modal-wrapper--open .task-modal').waitFor();
  await page.waitForFunction((key) => window.location.pathname.includes(`${key}-renamed-task`), first.key);
  assert.equal((await readStoredBoard(page)).tasks.find((item) => item.id === 'first')?.title, 'Renamed task');
});

test('неизвестная задача и чужая доска: красный тост и адрес доски', async (t) => {
  const page = await setup(t);
  const board = await serverBoard(page);

  await page.goto(address(page, `${board.key}-slug/ZZZ-404-putevaja`), { waitUntil: 'domcontentloaded' });
  await page.locator('.toast--error', { hasText: 'Задача не найдена' }).waitFor();
  await page.waitForFunction((key) => window.location.pathname.includes(`${key}-`), board.key);
  assert.equal(await page.locator('.modal-wrapper--open .task-modal').count(), 0);

  await page.goto(address(page, 'YYY-777-chuzhaja'), { waitUntil: 'domcontentloaded' });
  await page.locator('.toast--error', { hasText: 'Доска не найдена' }).waitFor();
  await page.waitForFunction((key) => window.location.pathname.includes(`${key}-`), board.key);

  // Мусор вместо адреса — трактуется как «не найдено», не как сбой парсинга.
  await page.goto(address(page, 'notifications'), { waitUntil: 'domcontentloaded' });
  await page.locator('.toast--error', { hasText: 'Доска не найдена' }).waitFor();
});

// Первый вход нового пользователя: адрес прошлой сессии не рождает ложного
// тоста «Доска не найдена». У нового аккаунта ключи выдаются сервером после
// первого сохранения, и его дефолтная доска «Задачи» — это тот же адрес
// /ZAD-1-zadachi: раньше роутер успевал объявить его «не найденным» и
// сбрасывал в корень, создавая ощущение, будто досок ZAD-1-zadachi несколько.
test('первый вход нового пользователя: адрес прошлой сессии без тостов (AC-006)', async (t) => {
  const page = await setup(t);
  await serverBoard(page);

  // Выход и регистрация нового пользователя прямо на адресе доски прошлой
  // сессии — экран авторизации живёт на том же URL (спецификация §7, задача 16).
  await page.evaluate(async () => {
    const token = document.cookie.match(/XSRF-TOKEN=([^;]+)/)?.[1];
    await fetch('/api/logout', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'X-XSRF-TOKEN': token ? decodeURIComponent(token) : '', Accept: 'application/json' },
    });
  });
  await page.goto(address(page, 'ZAD-1-zadachi'), { waitUntil: 'domcontentloaded' });
  await page.locator('.auth').waitFor();
  // Каждый показанный тост пишется в журнал — ловим и мимолётные.
  await page.evaluate(() => {
    const seen = [];
    new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        for (const node of mutation.addedNodes) {
          if (!(node instanceof HTMLElement)) continue;
          const toast = node.classList?.contains('toast') ? node : node.querySelector?.('.toast');
          if (toast) seen.push(toast.textContent);
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
    window.__seenToasts = seen;
  });
  await page.locator('.auth__toggle').click();
  // Шаг — карусель: поле берём только из активного шага, иначе во время
  // перехода можно нацелиться на сворачивающееся поле другого шага. Имя —
  // с суффиксом: тестовый бэкенд может быть уже знаком с прошлым прогоном.
  const user = `Первый Вход QA ${Date.now().toString(36)}`;
  const nameField = page.locator('.auth-step--active input');
  await nameField.waitFor();
  await nameField.fill(user);
  await page.getByRole('button', { name: 'Далее' }).click();
  const codeField = page.locator('.auth-step--active input');
  await codeField.waitFor();
  await codeField.fill('первый-вход');
  await page.getByRole('button', { name: 'Создать аккаунт' }).click();
  // Либо приложение загрузилось, либо форма объяснила ошибку — второе
  // перечисляем в тексте падения, а не таймаутом без причин.
  const outcome = await page.locator('.main-header').or(page.locator('.auth-field__error')).first().waitFor({ timeout: 20000 }).then(() => 'ok').catch(() => 'timeout');
  if (outcome === 'timeout') throw new Error('после регистрации не показался ни экран приложения, ни ошибка формы');
  const formError = await page.locator('.auth-field__error').allInnerTexts();
  assert.deepEqual(formError, [], 'регистрация прошла без ошибок формы');

  // Ключи своему борду сервер выдаёт после первого сохранения: всё это время
  // ни одного тоста — и когда ключи придут, /ZAD-1-zadachi открывает свою же
  // доску, а не «не найдено».
  await page.waitForTimeout(4000);
  const seen = await page.evaluate(() => window.__seenToasts ?? []);
  assert.ok(!seen.some((text) => String(text).includes('Доска не найдена')),
    `нет ложного тоста «Доска не найдена» (показано: ${JSON.stringify(seen)})`);
  assert.ok(page.url().endsWith('/ZAD-1-zadachi'), `адрес сохранён, а не сброшен: ${page.url()}`);
  await page.locator('.board-select__trigger-label', { hasText: 'Задачи' }).waitFor();

  // Перезагрузка: сервер уже подтвердил документ — адрес остаётся прежним.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.main-header').waitFor();
  await page.waitForTimeout(1500);
  assert.equal(await page.locator('.toast--error', { hasText: 'Доска не найдена' }).count(), 0,
    'тостов нет и после перезагрузки');
  assert.ok(page.url().endsWith('/ZAD-1-zadachi'), `адрес сохранён после перезагрузки: ${page.url()}`);
});

test('deep link заархивированной задачи: доска и тост про архив', async (t) => {
  const page = await setup(t);
  const board = await serverBoard(page);
  const second = board.tasks.find((item) => item.id === 'second');

  await page.evaluate(async (taskId) => {
    const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
    const cookie = window.document.cookie.split('; ').find((item) => item.startsWith('XSRF-TOKEN='));
    if (cookie) headers['X-XSRF-TOKEN'] = decodeURIComponent(cookie.slice('XSRF-TOKEN='.length));
    const response = await fetch('/api/board', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    const snapshot = await response.json();
    snapshot.boards[0].tasks = snapshot.boards[0].tasks.map((item) =>
      item.id === taskId ? { ...item, archived: true } : item);
    await fetch('/api/board', {
      method: 'PUT',
      credentials: 'same-origin',
      headers,
      body: JSON.stringify(snapshot),
    });
  }, 'second');

  await page.goto(address(page, `${board.key}-slug/${second.key}-second-task`), { waitUntil: 'domcontentloaded' });
  await page.locator('.toast--error', { hasText: 'Задача была заархивирована' }).waitFor();
  await page.waitForFunction((key) => window.location.pathname.includes(`${key}-`), board.key);
  assert.equal(await page.locator('.modal-wrapper--open .task-modal').count(), 0, 'модалка архивной задачи не открывается');
});

test('медленный сервер не рождает тостов «не найдено» (AC-006)', async (t) => {
  const page = await setup(t);
  const board = await serverBoard(page);

  // Ответ сервера задерживается: «не найдено» не должно прозвучать раньше.
  await page.route('**/api/board', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2500));
    await route.continue();
  });
  await page.goto(`${origin(page)}/${board.key}-slug/ZZZ-404-putevaja`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  assert.equal(await page.locator('.toast--error').count(), 0, 'до ответа сервера тостов нет');
  await page.locator('.toast--error', { hasText: 'Задача не найдена' }).waitFor({ timeout: 15000 });
});

test('дубль не меняет ключ исходной задачи, копия получает свой (AC-003)', async (t) => {
  const page = await setup(t);
  const board = await serverBoard(page);
  const first = board.tasks.find((item) => item.id === 'first');

  await page.locator('[data-task-id="first"]').click({ button: 'right' });
  await page.locator('.task-context-menu button', { hasText: 'Дублировать' }).click();
  await page.waitForTimeout(1100);

  // Ключи читаются с сервера: у исходной — прежний, у копии — новый.
  const after = await serverBoard(page);
  const original = after.tasks.find((item) => item.id === 'first');
  const copy = after.tasks.find((item) => item.id !== 'first' && item.id !== 'second');
  assert.equal(original.key, first.key, 'ключ исходной задачи стабилен');
  assert.ok(copy, 'копия создана');
  assert.ok(copy.key && copy.key !== first.key, `копия получила свой ключ: ${copy.key}`);
  const boardCode = board.key.slice(0, board.key.lastIndexOf('-'));
  assert.ok(copy.key.startsWith(`${boardCode}-`), `ключ копии — от кода доски: ${copy.key}`);

  // Перезагрузка: сервер отдаёт те же ключи — счётчики не откатываются.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.main-header').waitFor();
  const reloaded = await serverBoard(page);
  assert.equal(reloaded.tasks.find((item) => item.id === 'first').key, first.key);
  assert.equal(reloaded.tasks.find((item) => item.id === copy.id).key, copy.key);
});

// Слаг выборки (без ID) в адресе: режим «Задачи» активной выборки показывает
// /{доска}/{выборка}, задачи в нём адресуются /{доска}/{выборка}/{задача}.
async function createSelection(page, name) {
  await page.mouse.move(0, 0);
  await page.locator('.board-select__segments input[value="selection"]').evaluate((el) => el.parentElement.click());
  await page.locator('.board-select__popover').waitFor();
  await page.waitForTimeout(250);
  await page.getByRole('menuitem', { name: 'Создать выборку' }).click();
  const modal = page.locator('.modal-wrapper--open');
  await modal.waitFor();
  await modal.locator('input[placeholder="Название выборки"]').fill(name);
  await page.getByRole('button', { name: 'Создать выборку' }).click();
  await page.locator('.toast', { hasText: 'Выборка создана' }).last().waitFor();
}

test('слаг выборки в режиме «Задачи»: адрес списка и задачи внутри выборки', async (t) => {
  const page = await setup(t);
  const board = await serverBoard(page);

  await createSelection(page, 'Спринт планирование');
  // Создание открывает «План» выборки: адрес остаётся доски.
  assert.ok(new URL(page.url()).pathname.startsWith(`/${board.key}-`), `адрес доски на «Плане»: ${page.url()}`);
  assert.ok(!new URL(page.url()).pathname.includes('sprint'), `слага выборки на «Плане» нет: ${page.url()}`);

  // Режим «Задачи» добавляет слаг выборки транслитом имени (без ID).
  await page.locator('.main-header__selection-tabs label:has-text("Задачи")').click();
  await page.waitForFunction(() => window.location.pathname.includes('sprint-planirovanie'));
  assert.ok(new URL(page.url()).pathname.endsWith('-sprint-planirovanie'), `слаг выборки: ${page.url()}`);

  // Задача из «Задачи» выборки: трёхуровневый адрес.
  await page.locator('[data-track-id="A"]').hover();
  await page.locator('[data-track-id="A"] .track__add-task').click();
  const modal = page.locator('.modal-wrapper--open').filter({ has: page.locator('.task-modal') });
  await modal.waitFor();
  await modal.locator('.input--title').fill('Первая');
  await modal.locator('button[type="submit"]').click();
  await modal.waitFor({ state: 'detached' });

  // Сервер присваивает ключ новой задаче и отдаёт его эхом PUT: ждём ключ.
  let created;
  for (let attempt = 0; attempt < 40 && !created; attempt++) {
    const withTask = await serverBoard(page);
    created = withTask.tasks.find((item) => item.title === 'Первая' && item.key);
    if (!created) await page.waitForTimeout(150);
  }
  assert.ok(created?.key, 'сервер дал ключ новой задаче');

  // Окно выборки: та же задача живёт и в списке «Плана» (scope-drawer) —
  // кликаем инстанс в колонках.
  await page.locator('[data-board-columns] [data-task-id]', { hasText: 'Первая' }).click();
  await page.locator('.modal-wrapper--open .task-modal').waitFor();
  assert.ok(page.url().includes(`-sprint-planirovanie/${created.key}-pervaya`),
    `задача в выборке: ${page.url()}`);

  // Крестик: назад к списку выборки (режим «Задачи» сохраняется).
  await page.locator('.modal-wrapper--open .modal__close').click();
  await page.locator('.modal-wrapper--open').waitFor({ state: 'detached' });
  await page.waitForFunction(() => window.location.pathname.endsWith('-sprint-planirovanie'));
  assert.equal(new URL(page.url()).pathname.endsWith('-sprint-planirovanie'), true);
});

test('deep link выборки открывает её «Задачи», чужой слаг даёт тост', async (t) => {
  const page = await setup(t);
  const board = await serverBoard(page);
  await createSelection(page, 'Спринт планирование');

  // Слаг выборки канонизируется так же, как слаги досок и задач.
  await page.goto(`${origin(page)}/${board.key}-x/SPRINT-PLANIROVANIE`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.location.pathname.endsWith('-sprint-planirovanie'));
  assert.equal(new URL(page.url()).pathname.endsWith('-sprint-planirovanie'), true, `слаг в нижнем регистре: ${page.url()}`);
  await page.locator('.main-header__selection-tabs input[value="tasks"]').waitFor();
  assert.equal(await page.locator('.main-header__selection-tabs input[value="tasks"]').isChecked(), true,
    'открыт режим «Задачи» выборки');

  // Чужой слаг: тост и адрес доски. Как и с задачами, «не найдено» — после
  // того как сервер подтвердил документ.
  const before = await page.locator('.toast--error').count();
  await page.goto(`${origin(page)}/${board.key}-x/chuzhaja-vyborka`, { waitUntil: 'domcontentloaded' });
  await page.locator('.toast--error', { hasText: 'Выборка не найдена' }).waitFor();
  assert.equal(await page.locator('.toast--error').count(), before + 1, 'ровно один тост');
  await page.waitForFunction((key) => window.location.pathname.startsWith(`/${key}`) && !window.location.pathname.includes('chuzhaja'), board.key);
  assert.ok(new URL(page.url()).pathname.startsWith(`/${board.key}-`), `адрес доски: ${page.url()}`);
});

// Переход «Задачи → План» внутри выборки — смена вкладки, а не выход в
// «Вся доска»: слаг выборки уходит из адреса (так по спеке адресуется
// «План»), но выборка остаётся открытой.
test('вкладка «План» внутри выборки не переключает на «Вся доска»', async (t) => {
  const page = await setup(t);
  const board = await serverBoard(page);

  await createSelection(page, 'Спринт планирование');
  await page.locator('.main-header__selection-tabs label:has-text("Задачи")').click();
  await page.waitForFunction(() => window.location.pathname.includes('sprint-planirovanie'));

  // «План»: адрес канонизируется до доски, но выборка остаётся активной —
  // переключатель вкладок рендерится только у открытой выборки.
  await page.locator('.main-header__selection-tabs label:has-text("План")').click();
  await page.waitForFunction(() => !window.location.pathname.includes('sprint-planirovanie'));
  assert.ok(new URL(page.url()).pathname.startsWith(`/${board.key}-`), `адрес доски: ${page.url()}`);
  assert.equal(await page.locator('.main-header__selection-tabs').count(), 1, 'выборка остаётся открытой');

  // Обратно в «Задачи» — слаг выборки возвращается, выборка открыта.
  await page.locator('.main-header__selection-tabs label:has-text("Задачи")').click();
  await page.waitForFunction(() => window.location.pathname.endsWith('-sprint-planirovanie'));
  assert.equal(await page.locator('.main-header__selection-tabs').count(), 1, 'выборка всё ещё открыта');
});

// Закрытие модалки задачи — только закрытие: вид под ним не меняется. Задача
// из «Плана» адресуется через доску (без слага выборки), поэтому возврат по
// истории после закрытия попадал на адрес доски и переразбирался как deep
// link «Вся доска» — выборка гасла вместе с открытой панелью скоупа и
// планированием.
test('закрытие модалки задачи не гасит выборку: панель скоупа и планирование', async (t) => {
  const page = await setup(t, { readySelector: '[data-task-id]' });
  const board = await serverBoard(page);

  await createSelection(page, 'Спринт планирование');
  // Задача в скоупе: создаётся в режиме «Задачи» — она попадает в скоуп.
  await page.locator('.main-header__selection-tabs label:has-text("Задачи")').click();
  await page.locator('[data-track-id="A"]').hover();
  await page.locator('[data-track-id="A"] .track__add-task').click();
  const createModal = page.locator('.modal-wrapper--open').filter({ has: page.locator('.task-modal') });
  await createModal.waitFor();
  await createModal.locator('.input--title').fill('В скоупе');
  await createModal.locator('button[type="submit"]').click();
  await createModal.waitFor({ state: 'detached' });
  await page.locator('.main-header__selection-tabs label:has-text("План")').click();
  await page.waitForFunction(() => !window.location.pathname.includes('sprint-planirovanie'));

  // Панель скоупа открыта: клик по задаче в ней открывает модалку задачи.
  await page.locator('.scope-bubble-rotor button').click();
  await page.locator('.scope-drawer__list').waitFor();
  await page.locator('.scope-drawer__task', { hasText: 'В скоупе' }).click();
  await page.locator('.modal-wrapper--open .task-modal').waitFor();
  await page.locator('.modal-wrapper--open .modal__close').click();
  await page.locator('.modal-wrapper--open').waitFor({ state: 'detached' });
  await page.waitForFunction(() => !document.querySelector('.modal-wrapper--open'));
  assert.ok(new URL(page.url()).pathname.startsWith(`/${board.key}-`), `адрес доски на «Плане» после закрытия: ${page.url()}`);
  assert.equal(await page.locator('.main-header__selection-tabs').count(), 1, 'выборка остаётся открытой');
  assert.equal(await page.locator('.scope-drawer__list').count(), 1, 'панель скоупа открыта');

  // Планирование: модалка карточки стека закрывается так же.
  await page.locator('.scope-drawer__plan').click();
  await page.locator('[data-scope-planning]').waitFor();
  await page.locator('.scope-planning__stack li[data-plan-card]:not([data-plan-card="round-end"])').first().click();
  await page.locator('.modal-wrapper--open .task-modal').waitFor();
  await page.locator('.modal-wrapper--open .modal__close').click();
  await page.locator('.modal-wrapper--open').waitFor({ state: 'detached' });
  await page.waitForFunction(() => !document.querySelector('.modal-wrapper--open'));
  assert.equal(await page.locator('[data-scope-planning]').count(), 1, 'планирование открыто');
  assert.equal(await page.locator('.main-header__selection-tabs').count(), 1, 'выборка всё ещё открыта');
});

// Удаление задачи (trash) закрывает модалку ровно один раз: закрытие даёт
// ровно один шаг назад по истории. Двойное закрытие давало второй navigate(-1)
// — «внезапный» прыжок на лишнюю запись истории без действий пользователя.
test('удаление задачи: ровно один шаг назад по истории', async (t) => {
  const page = await setup(t);
  const board = await serverBoard(page);

  // Счётчик шагов history.go: закрытие модалки задачи — ровно один назад.
  await page.evaluate(() => {
    window.__historyGo = 0;
    const go = history.go.bind(history);
    history.go = (delta) => { window.__historyGo += delta ?? 0; return go(delta); };
  });

  // Сценарий пользователя: создать задачу…
  await page.locator('[data-track-id="A"]').hover();
  await page.locator('[data-track-id="A"] .track__add-task').click();
  const modal = page.locator('.modal-wrapper--open').filter({ has: page.locator('.task-modal') });
  await modal.waitFor();
  await modal.locator('.input--title').fill('Удаляемая');
  await modal.locator('button[type="submit"]').click();
  await modal.waitFor({ state: 'detached' });

  // Сервер присваивает ключ новой задаче и отдаёт его эхом PUT: ждём ключ —
  // без него у задачи ещё нет адреса.
  let created;
  for (let attempt = 0; attempt < 40 && !created; attempt++) {
    const withTask = await serverBoard(page);
    created = withTask.tasks.find((item) => item.title === 'Удаляемая' && item.key);
    if (!created) await page.waitForTimeout(150);
  }
  assert.ok(created?.key, 'сервер дал ключ новой задаче');

  // …открыть её (push адреса задачи)…
  await page.locator('[data-board-columns] [data-task-id]', { hasText: 'Удаляемая' }).first().click();
  await page.locator('.modal-wrapper--open .task-modal').waitFor();
  assert.ok(new URL(page.url()).pathname.includes('udalyaemaya'), `адрес задачи: ${page.url()}`);

  // …и удалить: модалка закрыта, тост есть, назад — ровно один шаг.
  await page.locator('.modal-wrapper--open .modal-footer__delete').click();
  await page.locator('.modal-wrapper--open').waitFor({ state: 'detached' });
  await page.locator('.toast').filter({ hasText: 'архивирована' }).last().waitFor();
  await page.waitForFunction(() => !window.location.pathname.includes('udalyaemaya'));

  assert.equal(await page.evaluate(() => window.__historyGo), -1, 'ровно один шаг назад по истории');
  assert.ok(new URL(page.url()).pathname.startsWith(`/${board.key}-`), `остались на доске: ${page.url()}`);
});

// Имена выборок не уникальны: сегмент адреса начинается с короткого
// идентификатора из id выборки, поэтому одноимённые выборки не сталкиваются.
test('одинаковые имена выборок: адреса различаются идентификатором', async (t) => {
  const page = await setup(t);
  const board = await serverBoard(page);
  await createSelection(page, 'Дубль');
  await createSelection(page, 'Дубль');

  const openTasksTab = async (nth) => {
    await page.mouse.move(0, 0);
    await page.locator('.board-select__segments input[value="selection"]').evaluate((el) => el.parentElement.click());
    await page.locator('.board-select__popover').waitFor();
    await page.waitForTimeout(250);
    await page.getByRole('menuitem', { name: 'Дубль' }).nth(nth).click();
    await page.locator('.main-header__selection-tabs label:has-text("Задачи")').click();
    await page.waitForFunction(() => window.location.pathname.endsWith('-dubl'));
    return new URL(page.url()).pathname;
  };

  const first = await openTasksTab(0);
  const second = await openTasksTab(1);
  assert.ok(first.startsWith(`/${board.key}-`), `адрес доски: ${first}`);
  assert.ok(first.endsWith('-dubl') && second.endsWith('-dubl'), `${first} / ${second}`);
  assert.notEqual(first, second, 'одноимённые выборки получили разные сегменты');

  // Прямые заходы: канонизация держит именно ту выборку, что в адресе.
  for (const path of [first, second]) {
    await page.goto(`${origin(page)}${path}`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction((value) => window.location.pathname === value, path);
    assert.equal(new URL(page.url()).pathname, path, `адрес выборки удержан: ${path}`);
    await page.locator('.main-header__selection-tabs input[value="tasks"]').waitFor();
  }
});
