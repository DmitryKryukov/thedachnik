import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture, readStoredBoard } from './helpers/browser.mjs';

function task(tags, id = 'existing') {
  return { id, title: id, description: '', status: 'Open', createdAt: '2026-10-22T00:00:00Z', trackId: 'qa', tags };
}

const { setup } = createBrowserFixture({
  selections: [],
  tracks: [{ id: 'qa', name: 'QA' }], tasks: [], username: 'Tag QA',
  height: 1100, readySelector: '.track__add-task', storage: 'legacy',
});

function modal(page) { return page.locator('.modal-wrapper--open').filter({ has: page.locator('.task-modal') }); }
function field(page) { return modal(page).locator('.tag-input'); }
function input(page) { return field(page).locator('input'); }
async function chips(page) { return field(page).locator('button.tag').allTextContents(); }
async function openNew(page) {
  const button = page.getByRole('button', { name: 'Добавить задачу', exact: true }).first();
  // Кнопка живёт за нижней кромкой вьюпорта и выезжает по наведению на колонку.
  await button.locator('xpath=ancestor::section[contains(@class,"track")][1]').hover();
  await button.click();
}
async function openTask(page, id = 'existing') { await page.locator(`[data-task-id="${id}"]`).click(); }
// Черновик новой задачи живёт в карте вида досок (dk_board_view) отдельно
// на каждую доску; в тесте одна доска — берём её запись.
async function readDraft(page) {
  return page.evaluate(() => {
    const map = JSON.parse(localStorage.getItem('dk_board_view') ?? '{}');
    return Object.values(map)[0]?.draft ?? null;
  });
}
async function readTasks(page) { return (await readStoredBoard(page)).tasks; }
async function saveButton(page) { await modal(page).locator('button[type="submit"]').click(); }
async function atCaret(page, position, end = position) {
  await input(page).evaluate((el, [start, end]) => { el.focus(); el.setSelectionRange(start, end); }, [position, end]);
}

test('ввод: запятая, пробелы, дубли, Enter и blur', async (t) => {
  const page = await setup(t);
  await openNew(page);
  await input(page).fill(' alpha ');
  await input(page).press(',');
  await input(page).fill('alpha');
  await input(page).press(',');
  await input(page).fill(' beta ');
  await input(page).press('Enter');
  assert.deepEqual(await chips(page), ['alpha', 'beta']);
  assert.equal(await modal(page).count(), 1, 'Enter не отправляет форму');
  await input(page).fill(' gamma ');
  await modal(page).locator('textarea').click();
  assert.deepEqual(await chips(page), ['alpha', 'beta', 'gamma']);
  await saveButton(page);
  assert.deepEqual((await readTasks(page))[0].tags, ['alpha', 'beta', 'gamma']);
});

test('вставка/мобильный input без keydown сразу разбивает список', async (t) => {
  const page = await setup(t);
  await openNew(page);
  await input(page).fill(' alpha, , beta,alpha, gamma');
  assert.deepEqual(await chips(page), ['alpha', 'beta']);
  assert.equal(await input(page).inputValue(), 'gamma');
  await input(page).press('Control+Shift+KeyS');
  assert.deepEqual((await readTasks(page))[0].tags, ['alpha', 'beta', 'gamma']);
});

test('пустые разделители и пробелы не создают тэги', async (t) => {
  const page = await setup(t);
  await openNew(page);
  await input(page).fill(' , ,, ');
  await input(page).press('Enter');
  assert.deepEqual(await chips(page), []);
  assert.equal(await input(page).inputValue(), '');
  await saveButton(page);
  assert.deepEqual((await readTasks(page))[0].tags, []);
});

test('вставка списка в правку заменяет тэг на блок на прежнем месте', async (t) => {
  const page = await setup(t, { tasks: [task(['alpha', 'beta', 'gamma'])] });
  await openTask(page);
  await field(page).getByRole('button', { name: 'beta', exact: true }).click();
  await input(page).fill('new, alpha, second, new');
  assert.deepEqual(await chips(page), ['alpha', 'new', 'second', 'gamma']);
  await saveButton(page);
  assert.deepEqual((await readTasks(page))[0].tags, ['alpha', 'new', 'second', 'gamma']);
});

test('запятая в середине текста и вместо выделения сохраняет обе части', async (t) => {
  const page = await setup(t);
  await openNew(page);
  await input(page).fill('alphabeta');
  await atCaret(page, 5);
  await input(page).press(',');
  assert.deepEqual(await chips(page), ['alpha']);
  assert.equal(await input(page).inputValue(), 'beta');
  await input(page).press('Enter');
  await field(page).getByRole('button', { name: 'alpha', exact: true }).click();
  await atCaret(page, 2, 3);
  await input(page).press(',');
  assert.deepEqual(await chips(page), ['al', 'ha', 'beta']);
});

test('клик по тэгу сохраняет текущий ввод и правку до смены индекса', async (t) => {
  const page = await setup(t, { tasks: [task(['alpha', 'beta', 'gamma'])] });
  await openTask(page);
  await input(page).fill('delta');
  await field(page).getByRole('button', { name: 'beta', exact: true }).click();
  assert.equal(await input(page).inputValue(), 'beta');
  await input(page).fill('alpha');
  await field(page).getByRole('button', { name: 'gamma', exact: true }).click();
  assert.equal(await input(page).inputValue(), 'gamma');
  await input(page).fill('renamed');
  await saveButton(page);
  assert.deepEqual((await readTasks(page))[0].tags, ['alpha', 'renamed', 'delta']);
});

test('клик по свободному месту подтверждает правку и возвращает ввод', async (t) => {
  const page = await setup(t, { tasks: [task(['alpha'])] });
  await openTask(page);
  await field(page).getByRole('button', { name: 'alpha', exact: true }).click();
  await input(page).fill('renamed');
  const box = await field(page).boundingBox();
  await field(page).click({ position: { x: box.width - 2, y: 24 } });
  assert.deepEqual(await chips(page), ['renamed']);
  assert.equal(await input(page).inputValue(), '');
  assert.equal(await input(page).evaluate((el) => document.activeElement === el), true);
});

test('стрелка вправо после схлопывания дубля открывает правильного соседа', async (t) => {
  const page = await setup(t, { tasks: [task(['alpha', 'beta', 'gamma'])] });
  await openTask(page);
  await field(page).getByRole('button', { name: 'beta', exact: true }).click();
  await input(page).fill('alpha');
  await input(page).press('ArrowRight');
  assert.equal(await input(page).inputValue(), 'gamma');
  await input(page).fill('changed');
  await saveButton(page);
  assert.deepEqual((await readTasks(page))[0].tags, ['alpha', 'changed']);
});

test('стрелки после удаления тэга и pending-ввод не теряют данные', async (t) => {
  const page = await setup(t, { tasks: [task(['alpha', 'beta', 'gamma'])] });
  await openTask(page);
  await input(page).fill('delta');
  await atCaret(page, 0);
  await input(page).press('ArrowLeft');
  assert.equal(await input(page).inputValue(), 'gamma');
  await input(page).fill('');
  await input(page).press('ArrowRight');
  assert.equal(await input(page).inputValue(), 'delta');
  await atCaret(page, 0);
  await input(page).press('ArrowLeft');
  assert.equal(await input(page).inputValue(), 'beta');
  await input(page).press('Enter');
  assert.deepEqual(await chips(page), ['alpha', 'beta', 'delta']);
});

test('Shift+стрелка выделяет текст, Backspace удаляет букву/пустой тэг', async (t) => {
  const page = await setup(t, { tasks: [task(['alpha', '😀'])] });
  await openTask(page);
  await input(page).press('Backspace');
  assert.equal(await input(page).inputValue(), '', 'эмодзи удалён целиком');
  await input(page).press('Backspace');
  assert.equal(await input(page).inputValue(), 'alpha');
  await atCaret(page, 5);
  await input(page).press('Shift+ArrowLeft');
  assert.deepEqual(await input(page).evaluate((el) => [el.selectionStart, el.selectionEnd]), [4, 5]);
  await input(page).press('Backspace');
  await saveButton(page);
  assert.deepEqual((await readTasks(page))[0].tags, ['alph']);
});

// Shift+S в текстовом поле — ввод символа, а не сохранение (заглавные «S»/«Ы»
// иначе не набрать): сохраняют Cmd/Ctrl+Shift+S без потери фокуса.
for (const shortcut of ['Control+Shift+KeyS', 'Meta+Shift+KeyS']) {
  test(`${shortcut}: сохраняет новый текст и правку без blur`, async (t) => {
    const page = await setup(t, { tasks: [task(['alpha'])] });
    await openTask(page);
    await input(page).fill('beta');
    await input(page).press(shortcut);
    assert.deepEqual((await readTasks(page))[0].tags, ['alpha', 'beta']);
    await field(page).getByRole('button', { name: 'alpha', exact: true }).click();
    await input(page).fill('renamed');
    await input(page).press(shortcut);
    assert.deepEqual((await readTasks(page))[0].tags, ['renamed', 'beta']);
  });
}

test('Shift+S в поле тэгов набирает символ, а не сохраняет задачу', async (t) => {
  const page = await setup(t, { tasks: [task(['alpha'])] });
  await openTask(page);
  await input(page).fill('beta');
  await input(page).press('Shift+KeyS');
  // Символ «Ы» (рус) / «S» (англ) уходит в поле; задача не сохраняется.
  assert.match(await input(page).inputValue(), /beta.$/u, 'символ набран');
  assert.deepEqual((await readTasks(page))[0].tags, ['alpha'], 'сохранения не было');
  assert.equal(await modal(page).count(), 1, 'модалка не закрылась');
});

test('сохранение без закрытия создаёт задачу один раз и обновляет базу сравнения', async (t) => {
  const page = await setup(t);
  await openNew(page);
  await input(page).fill('alpha');
  await input(page).press('Control+Shift+KeyS');
  assert.equal((await readTasks(page)).length, 1);
  const id = (await readTasks(page))[0].id;
  const firstToasts = await page.locator('.toast').count();
  await input(page).press('Control+Shift+KeyS');
  assert.equal((await readTasks(page)).length, 1);
  assert.equal((await readTasks(page))[0].title, 'Новая задача');
  assert.equal(await page.locator('.toast').count(), firstToasts, 'нет тоста для сохранения без правок');
  await input(page).fill('beta');
  await input(page).press('Control+Shift+KeyS');
  assert.equal((await readTasks(page))[0].id, id);
  assert.deepEqual((await readTasks(page))[0].tags, ['beta']);
  await modal(page).locator('.modal__close').click();
  assert.equal((await readTasks(page)).length, 1);
});

test('черновик сохраняет незавершённый тэг сразу и восстанавливается после reload', async (t) => {
  const page = await setup(t);
  await openNew(page);
  await input(page).fill('draft tag');
  assert.deepEqual((await readDraft(page)).tags, ['draft tag']);
  await page.reload();
  await openNew(page);
  assert.deepEqual(await chips(page), ['draft tag']);
  await input(page).fill('second');
  await modal(page).locator('.modal__close').click();
  await openNew(page);
  assert.deepEqual(await chips(page), ['draft tag', 'second']);
  assert.equal(await input(page).inputValue(), '');
});

test('незавершённая правка тэга попадает в черновик до потери фокуса', async (t) => {
  const page = await setup(t);
  await openNew(page);
  await input(page).fill('alpha');
  await input(page).press('Enter');
  await field(page).getByRole('button', { name: 'alpha', exact: true }).click();
  await input(page).fill('renamed');
  assert.deepEqual((await readDraft(page)).tags, ['renamed']);
  await page.reload();
  await openNew(page);
  assert.deepEqual(await chips(page), ['renamed']);
});

test('очистка последнего тэга сохраняется хоткеем прямо из пустой правки', async (t) => {
  const page = await setup(t, { tasks: [task(['alpha'])] });
  await openTask(page);
  await field(page).getByRole('button', { name: 'alpha', exact: true }).click();
  await input(page).fill('');
  // Хоткей формы из поля: Cmd/Ctrl+Shift+S сохраняет без потери фокуса
  // (Shift+S в поле — ввод символа).
  await input(page).press('Control+Shift+KeyS');
  assert.deepEqual((await readTasks(page))[0].tags, []);
  await modal(page).locator('.modal__close').click();
  await openTask(page);
  assert.deepEqual(await chips(page), []);
});

test('ошибка обязательного заголовка не теряет незавершённый тэг', async (t) => {
  const page = await setup(t, { tasks: [task(['alpha'])] });
  await openTask(page);
  await modal(page).locator('textarea').fill('');
  await input(page).fill('beta');
  // Пустой заголовок блокирует сохранение: ошибка, но незавершённый тэг жив.
  await saveButton(page);
  assert.equal(await modal(page).count(), 1);
  assert.deepEqual((await readTasks(page))[0].tags, ['alpha']);
  await modal(page).locator('textarea').fill('fixed');
  await saveButton(page);
  assert.deepEqual((await readTasks(page))[0].tags, ['alpha', 'beta']);
});

test('повторное сохранение без правок не мешает undo/redo тэгов задачи', async (t) => {
  const page = await setup(t, { tasks: [task(['alpha'])] });
  await openTask(page);
  await input(page).fill('beta');
  await input(page).press('Control+Shift+KeyS');
  await input(page).press('Control+Shift+KeyS');
  await modal(page).locator('.modal__close').click();
  await page.locator('body').click({ position: { x: 4, y: 4 } });
  await page.keyboard.press('Control+KeyZ');
  assert.deepEqual((await readTasks(page))[0].tags, ['alpha']);
  await page.keyboard.press('Control+Shift+KeyZ');
  assert.deepEqual((await readTasks(page))[0].tags, ['alpha', 'beta']);
});

test('сохранение по физической KeyS работает с кириллической раскладкой', async (t) => {
  // Матч по event.code: «Ы» (key) на физической S вне полей ввода сохраняет
  // форму; в текстовом поле та же комбинация — ввод символа (docs/HOT-KEYS).
  const page = await setup(t);
  await openNew(page);
  await input(page).fill('работа');
  await modal(page).locator('button[type="submit"]').dispatchEvent('keydown', { key: 'Ы', code: 'KeyS', shiftKey: true, bubbles: true });
  assert.equal(await modal(page).count(), 0);
  assert.deepEqual((await readTasks(page))[0].tags, ['работа']);
});

test('Escape из правки закрывает без сохранения, очищает черновик и не создаёт undo', async (t) => {
  const page = await setup(t, { tasks: [task(['alpha'])] });
  await openTask(page);
  await field(page).getByRole('button', { name: 'alpha', exact: true }).click();
  await input(page).fill('discard');
  await input(page).press('Escape');
  assert.equal(await modal(page).count(), 0);
  assert.deepEqual((await readTasks(page))[0].tags, ['alpha']);
  assert.equal(await page.locator('.toast').count(), 0);
  await openNew(page);
  await input(page).fill('discard draft');
  await input(page).press('Escape');
  assert.equal(await readDraft(page), null);
  await openNew(page);
  assert.deepEqual(await chips(page), []);
  assert.equal(await input(page).inputValue(), '');
});

for (const close of ['cross', 'overlay', 'drag']) {
  test(`${close}: сохранение при закрытии включает текущую правку`, async (t) => {
    const page = await setup(t, { tasks: [task(['alpha'])], settings: { dk_motion_enabled: close === 'drag' } });
    await openTask(page);
    await field(page).getByRole('button', { name: 'alpha', exact: true }).click();
    await input(page).fill('saved');
    if (close === 'cross') await modal(page).locator('.modal__close').click();
    if (close === 'overlay') await modal(page).locator('.modal-wrapper__overlay').click({ position: { x: 5, y: 5 } });
    if (close === 'drag') {
      // Raw mouse coordinates need a stationary header after the opening transition.
      await modal(page).locator('.modal').evaluate((element) => Promise.all(
        element.getAnimations().map((animation) => animation.finished.catch(() => {})),
      ).then(() => undefined));
      const header = await modal(page).locator('.modal-header').boundingBox();
      await page.mouse.move(header.x + 60, header.y + 20);
      await page.mouse.down();
      await page.mouse.move(header.x + 60, header.y + 650, { steps: 12 });
      await page.mouse.up();
    }
    assert.equal(await modal(page).count(), 0);
    assert.deepEqual((await readTasks(page))[0].tags, ['saved']);
  });
}

test('выключенное сохранение при закрытии: нет переноса ввода между задачами', async (t) => {
  const page = await setup(t, { tasks: [task(['alpha']), task(['beta'], 'other')], settings: { dk_save_task_draft_on_close: false } });
  await openTask(page);
  await input(page).fill('discard');
  await modal(page).locator('.modal__close').click();
  await openTask(page, 'other');
  assert.deepEqual(await chips(page), ['beta']);
  assert.equal(await input(page).inputValue(), '');
  await input(page).fill('discard new');
  await modal(page).locator('.modal__close').click();
  assert.deepEqual((await readTasks(page)).map((task) => task.tags), [['alpha'], ['beta']]);
  assert.equal(await readDraft(page), null);
});

test('выключенные хоткеи не сохраняют форму; Enter/Tab и кнопка работают', async (t) => {
  const page = await setup(t, { settings: { dk_hotkeys_enabled: false } });
  await openNew(page);
  await input(page).fill('alpha');
  await input(page).press('Shift+KeyS');
  await input(page).press('Control+Shift+KeyS');
  assert.deepEqual(await readTasks(page), []);
  await input(page).press('Enter');
  assert.equal(await modal(page).count(), 1);
  await input(page).fill('beta');
  await input(page).press('Tab');
  assert.deepEqual(await chips(page), ['alphaS', 'beta']);
  await saveButton(page);
  assert.deepEqual((await readTasks(page))[0].tags, ['alphaS', 'beta']);
});

test('IME: разделители и хоткеи не прерывают композицию', async (t) => {
  const page = await setup(t);
  await openNew(page);
  await input(page).dispatchEvent('compositionstart');
  await input(page).fill('日本,語');
  await input(page).dispatchEvent('keydown', { key: 'Enter', code: 'Enter', isComposing: true, bubbles: true });
  await input(page).dispatchEvent('keydown', { key: 'S', code: 'KeyS', shiftKey: true, isComposing: true, bubbles: true });
  await input(page).dispatchEvent('keydown', { key: 'Escape', code: 'Escape', isComposing: true, bubbles: true });
  await input(page).dispatchEvent('keydown', { key: 'S', code: 'KeyS', keyCode: 229, shiftKey: true, bubbles: true });
  assert.deepEqual(await chips(page), []);
  assert.deepEqual(await readTasks(page), []);
  await input(page).dispatchEvent('compositionend', { data: '日本,語' });
  assert.deepEqual(await chips(page), ['日本']);
  assert.equal(await input(page).inputValue(), '語');
  // Композиция закончена: сохранение кнопкой включает незавершённый тэг.
  await saveButton(page);
  assert.deepEqual((await readTasks(page))[0].tags, ['日本', '語']);
  await openTask(page, (await readTasks(page))[0].id);
  await field(page).getByRole('button', { name: '日本', exact: true }).click();
  await input(page).dispatchEvent('compositionstart');
  await input(page).fill('新,規');
  await input(page).dispatchEvent('keydown', { key: 'Enter', code: 'Enter', isComposing: true, bubbles: true });
  assert.equal(await input(page).inputValue(), '新,規');
  await input(page).dispatchEvent('compositionend', { data: '新,規' });
  assert.deepEqual(await chips(page), ['新', '規', '語']);
});

for (const theme of ['light', 'dark']) {
  for (const width of [1440, 390]) {
    test(`высота 48px и перенос строк: ${theme}, viewport ${width}px`, async (t) => {
      const page = await setup(t, { theme, width });
      await openNew(page);
      const height = async () => (await field(page).boundingBox()).height;
      assert.equal(await height(), 48, 'плейсхолдер');
      await input(page).fill('a');
      assert.equal(await height(), 48, 'первый символ');
      await input(page).fill('новый  длинный тэг с пробелами '.repeat(100));
      assert.equal(await height(), 48, 'длинный ввод с пробелами');
      assert.deepEqual(await input(page).evaluate((el) => ({
        before: getComputedStyle(el.parentElement, '::before').display,
        after: getComputedStyle(el.parentElement, '::after').display,
      })), { before: 'none', after: 'none' }, 'ввод нового тэга тоже без фейдов');
      await input(page).fill('a');
      await input(page).press(',');
      assert.equal(await height(), 48, 'первый подтверждённый тэг');
      await field(page).getByRole('button', { name: 'a', exact: true }).click();
      assert.equal(await height(), 48, 'правка');
      await input(page).fill('');
      assert.equal(await height(), 48, 'пустая правка');
      await input(page).press('Enter');
      assert.equal(await height(), 48, 'удаление последнего тэга');
      await input(page).fill('long'.repeat(100));
      assert.equal(await height(), 48, 'длинный одиночный тэг');
      assert.ok(await input(page).evaluate((el) => el.scrollWidth > el.clientWidth));
      await input(page).press(',');
      assert.equal(await height(), 48, 'длинный одиночный тэг с хвостовой запятой');
      await input(page).press('Enter');
      assert.equal(await height(), 48, 'подтверждённый длинный одиночный тэг');
      await input(page).fill(Array.from({ length: 20 }, (_, i) => `tag-${i}`).join(',') + ',');
      assert.ok(await height() > 48, 'рост только при нескольких строках');
      const box = await field(page).boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width, 'поле помещается во viewport');
    });

    test(`длинный текст: высота правки, правый край и фейды — ${theme}, ${width}px`, async (t) => {
      const page = await setup(t, { theme, width, tasks: [task(['short'])] });
      await openTask(page);
      await field(page).getByRole('button', { name: 'short', exact: true }).click();
      const texts = [
        'длинная строка с пробелами '.repeat(100),
        'unbroken'.repeat(200),
        'слово  с   повторными    пробелами '.repeat(100),
      ];
      for (const text of texts) {
        await input(page).fill(text);
        const geometry = await input(page).evaluate((el) => {
          const chip = el.parentElement;
          const ghost = chip.querySelector('.tag-input__ghost');
          return {
            fieldHeight: chip.parentElement.getBoundingClientRect().height,
            chipHeight: chip.getBoundingClientRect().height,
            ghostHeight: ghost.getBoundingClientRect().height,
            ghostContentHeight: ghost.clientHeight - parseFloat(getComputedStyle(ghost).paddingTop) - parseFloat(getComputedStyle(ghost).paddingBottom),
            chipPadding: getComputedStyle(chip).padding,
            paddingLeft: getComputedStyle(el).paddingLeft,
            textIndent: getComputedStyle(el).textIndent,
            inputRight: el.getBoundingClientRect().right,
            chipRight: chip.getBoundingClientRect().right,
            paddingRight: getComputedStyle(el).paddingRight,
            before: getComputedStyle(chip, '::before').display,
            after: getComputedStyle(chip, '::after').display,
            overflow: el.scrollWidth > el.clientWidth,
          };
        });
        assert.equal(geometry.fieldHeight, 48, JSON.stringify(geometry));
        assert.equal(geometry.chipHeight, 28, 'чип остаётся однострочным');
        assert.equal(geometry.ghostHeight, 28, 'измерительный текст с отступами не переносится');
        assert.equal(geometry.ghostContentHeight, 20);
        assert.equal(geometry.chipPadding, '0px', 'оболочка редактируемого тэга без padding');
        assert.equal(geometry.paddingLeft, '0px', 'нет фиксированного левого padding ввода');
        assert.equal(geometry.textIndent, '6px', 'отступ принадлежит прокручиваемой строке');
        assert.equal(geometry.inputRight, geometry.chipRight, 'ввод доходит до края чипа');
        assert.equal(geometry.paddingRight, '0px', 'справа нет пустой полосы перед обрезкой');
        assert.equal(geometry.before, 'none', 'нет левого фейда при правке');
        assert.equal(geometry.after, 'none', 'нет правого фейда при правке');
        assert.equal(geometry.overflow, true);
        await input(page).press('End');
        assert.ok(await input(page).evaluate((el) => el.scrollLeft > 0), 'ввод прокручивается к каретке');
        await input(page).press('Home');
        const start = await input(page).evaluate((el) => ({
          scrollLeft: el.scrollLeft,
          indent: parseFloat(getComputedStyle(el).textIndent),
        }));
        // Chrome может оставить scrollLeft на величину text-indent: текст
        // начинается с этого отступа и всё равно виден целиком.
        assert.ok(start.scrollLeft <= start.indent, 'начало текста доступно');
      }
      await input(page).press('Enter');
      const display = field(page).locator('button.tag');
      assert.equal((await field(page).boundingBox()).height, 48);
      assert.deepEqual(await display.evaluate((el) => {
        const range = document.createRange();
        range.setStart(el.firstChild, 0);
        range.setEnd(el.firstChild, 5);
        return {
          before: getComputedStyle(el, '::before').display,
          after: getComputedStyle(el, '::after').display,
          startVisible: range.getBoundingClientRect().left >= el.getBoundingClientRect().left,
        };
      }), { before: 'none', after: 'block', startVisible: true });
      await display.click();
      await input(page).fill('short');
      await input(page).press('Enter');
      assert.equal(await field(page).locator('button.tag').evaluate((el) => getComputedStyle(el, '::after').display), 'none', 'короткому тэгу фейд не нужен');
    });
  }
}

for (const theme of ['light', 'dark']) {
  for (const width of [1440, 390]) {
    test(`отступы при переключении правки и гэп строк 10px — ${theme}, ${width}px`, async (t) => {
      const labels = Array.from({ length: 3 }, (_, i) => `row-${i}-${'x'.repeat(34)}`);
      const page = await setup(t, { theme, width, tasks: [task(labels)] });
      await openTask(page);
      const gaps = await field(page).evaluate((el) => {
        const chips = [...el.querySelectorAll('button.tag')];
        return {
          row: getComputedStyle(el).rowGap,
          column: getComputedStyle(el).columnGap,
          actual: chips.slice(1).map((chip, i) => chip.getBoundingClientRect().top - chips[i].getBoundingClientRect().bottom),
        };
      });
      assert.deepEqual(gaps, { row: '10px', column: '2px', actual: [10, 10] });
      const originalFieldHeight = (await field(page).boundingBox()).height;
      for (const text of ['короткий', 'два  слова', 'очень длинный тэг '.repeat(100)]) {
        const display = field(page).locator('button.tag').nth(1);
        await display.click();
        await input(page).fill(text);
        await input(page).press('Enter');
        const button = field(page).locator('button.tag').nth(1);
        const before = await button.evaluate((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          const box = el.getBoundingClientRect();
          return {
            x: box.x, y: box.y, width: box.width, height: box.height,
            textLeft: range.getBoundingClientRect().left,
            padding: getComputedStyle(el).padding,
          };
        });
        await button.click();
        const editing = await input(page).evaluate((el) => {
          const chip = el.parentElement;
          const ghost = chip.querySelector('.tag-input__ghost');
          const range = document.createRange();
          range.selectNodeContents(ghost);
          const box = chip.getBoundingClientRect();
          return {
            x: box.x, y: box.y, width: box.width, height: box.height,
            textLeft: range.getBoundingClientRect().left,
            padding: getComputedStyle(chip).padding,
            ghostPadding: getComputedStyle(ghost).padding,
            inputPadding: getComputedStyle(el).padding,
            indent: getComputedStyle(el).textIndent,
          };
        });
        const { padding, ...geometryBefore } = before;
        const { padding: chipPadding, ghostPadding, inputPadding, indent, ...geometryEditing } = editing;
        assert.deepEqual(geometryEditing, geometryBefore, 'размер, позиция и начало текста при переключении совпадают');
        assert.equal(padding, '4px 6px');
        assert.equal(chipPadding, '0px');
        assert.equal(ghostPadding, '4px 6px');
        assert.equal(inputPadding, '4px 0px');
        assert.equal(indent, '6px');
        await input(page).press('Enter');
      }
      await saveButton(page);
      await openTask(page);
      assert.ok(originalFieldHeight > 48);
      assert.equal((await readTasks(page))[0].tags[1], 'очень длинный тэг '.repeat(100).trim());
    });

    test(`тэги карточки: максимум 220px, правый фейд и resize — ${theme}, ${width}px`, async (t) => {
      const labels = ['ui', 'medium-tag-1234567890', 'длинный текст '.repeat(100).trim(), 'unbroken'.repeat(100)];
      const page = await setup(t, {
        theme, width, tasks: [task(labels)],
        settings: { dk_motion_enabled: width === 1440 },
      });
      const tags = page.locator('[data-task-id="existing"] .task__tag');
      await page.waitForFunction(() => [...document.querySelectorAll('[data-task-id="existing"] .task__tag')].slice(2).every((el) => getComputedStyle(el, '::after').opacity === '1'));
      const geometry = await tags.evaluateAll((els) => els.map((el) => ({
        width: el.offsetWidth,
        height: el.offsetHeight,
        overflow: el.scrollWidth > el.clientWidth + 1,
        fade: getComputedStyle(el, '::after').opacity,
        mask: getComputedStyle(el, '::after').maskImage,
        text: el.textContent,
      })));
      assert.ok(geometry.every((tag) => tag.width <= 220 && tag.height === 20));
      assert.deepEqual(geometry.map((tag) => tag.overflow), [false, false, true, true]);
      assert.deepEqual(geometry.map((tag) => tag.fade), ['0', '0', '1', '1']);
      assert.ok(geometry[2].mask.includes('linear-gradient'));
      assert.deepEqual(geometry.map((tag) => tag.text), labels);
      assert.equal(geometry[2].width, 220);
      await page.locator('[data-task-id="existing"] .task__tags').evaluate((el) => { el.style.maxWidth = '120px'; });
      await page.waitForFunction(() => document.querySelector('[data-task-id="existing"] .task__tag:nth-child(2)').classList.contains('task__tag--overflow'));
      assert.equal(await tags.nth(1).evaluate((el) => el.offsetWidth), 120);
      await page.locator('[data-task-id="existing"] .task__tags').evaluate((el) => { el.style.maxWidth = ''; });
      await page.waitForFunction(() => !document.querySelector('[data-task-id="existing"] .task__tag:nth-child(2)').classList.contains('task__tag--overflow'));
      await tags.nth(2).click();
      assert.equal(await modal(page).count(), 1, 'фейд не перехватывает клик по задаче');
      await page.keyboard.press('Escape');
      await page.locator('[data-task-id="existing"]').click({ button: 'right' });
      const focused = page.locator('.task-focus-card .task__tag').nth(2);
      await focused.waitFor();
      await page.waitForFunction(() => {
        const el = document.querySelector('.task-focus-card .task__tag:nth-child(3)');
        return el && getComputedStyle(el, '::after').opacity === '1';
      });
      assert.equal(await focused.evaluate((el) => el.offsetWidth), 220, 'то же ограничение в фокус-карточке');
      assert.equal(await focused.evaluate((el) => getComputedStyle(el, '::after').opacity), '1');
      await page.keyboard.press('Escape');
      assert.deepEqual((await readTasks(page))[0].tags, labels);
    });
  }
}

test('Escape from an existing task preserves an independent creation draft', async (t) => {
  const page = await setup(t, { tasks: [task(['existing'])], settings: { dk_save_task_draft_on_close: true } });
  await openNew(page);
  await modal(page).locator('textarea').fill('Independent draft');
  await input(page).fill('unfinished tag');
  await modal(page).locator('.modal__close').click();
  await openTask(page);
  await input(page).fill('discard this edit');
  await page.keyboard.press('Escape');
  await openNew(page);
  assert.equal(await modal(page).locator('textarea').inputValue(), 'Independent draft');
  assert.deepEqual(await chips(page), ['unfinished tag']);
  assert.deepEqual((await readTasks(page))[0].tags, ['existing']);
});

test('Enter activates native buttons and dropdown options even with hotkeys disabled', async (t) => {
  const page = await setup(t, { settings: { dk_hotkeys_enabled: false } });
  await openNew(page);
  const trigger = modal(page).locator('.task-type__trigger');
  await trigger.focus();
  await page.keyboard.press('Enter');
  assert.equal(await trigger.getAttribute('aria-expanded'), 'true');
  const option = modal(page).locator('.task-type__option').nth(1);
  await option.focus();
  await page.keyboard.press('Enter');
  assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
  await modal(page).locator('textarea').fill('Saved with Enter');
  await modal(page).locator('button[type="submit"]').focus();
  await page.keyboard.press('Enter');
  await modal(page).waitFor({ state: 'hidden' });
  assert.equal((await readTasks(page))[0].title, 'Saved with Enter');
});

for (const theme of ['light', 'dark']) {
  test(`modal Tab scope, lazy editor focus and link portal — ${theme}`, async (t) => {
    const page = await setup(t, { theme });
    await openNew(page);
    await modal(page).locator('.md-editor__styled[contenteditable="true"]').waitFor();
    await page.waitForFunction(() => document.activeElement?.matches('.task-modal textarea'));
    assert.equal(await modal(page).locator('textarea').evaluate((element) => document.activeElement === element), true, 'loading the editor preserves the first-field focus');
    const submit = modal(page).locator('button[type="submit"]');
    const close = modal(page).locator('.modal__close');
    await submit.focus();
    await page.keyboard.press('Tab');
    assert.equal(await close.evaluate((element) => document.activeElement === element), true);
    await page.keyboard.press('Shift+Tab');
    assert.equal(await submit.evaluate((element) => document.activeElement === element), true);
    assert.equal(await page.locator('main').evaluate((element) => !!element.closest('[inert]')), true, 'the background is inert');
    const editor = modal(page).locator('.md-editor__styled[contenteditable="true"]');
    await editor.fill('Linked text');
    await editor.press('Control+KeyK');
    const url = page.locator('.md-link-balloon__form input[name="url"]');
    await url.waitFor();
    await url.fill('https://example.com');
    assert.equal(await url.evaluate((element) => document.activeElement === element), true, 'the portal belongs to the active modal');
    await url.press('Escape');
    assert.equal(await modal(page).count(), 1, 'Escape dismisses the link editor only');
    await page.keyboard.press('Escape');
    await modal(page).waitFor({ state: 'hidden' });
    assert.equal(await page.locator('main').evaluate((element) => !!element.closest('[inert]')), false);
  });
}

test('only the upper confirmation handles Escape and restores focus to settings', async (t) => {
  const page = await setup(t);
  await page.getByRole('button', { name: 'Меню пользователя', exact: true }).click();
  await page.getByRole('button', { name: 'Настройки', exact: true }).click();
  const settings = page.locator('.modal-wrapper--open').filter({ has: page.locator('.settings-modal') });
  const archive = settings.getByRole('button', { name: 'Заархивировать всё', exact: true });
  await archive.focus();
  await page.keyboard.press('Enter');
  const confirm = page.locator('.confirm-modal--open');
  await confirm.waitFor();
  assert.equal(await confirm.getByRole('button').count(), 2, 'one close control and one confirmation');
  assert.equal(await settings.evaluate((element) => element.inert), true);
  await page.keyboard.press('Escape');
  await confirm.waitFor({ state: 'hidden' });
  assert.equal(await settings.count(), 1);
  await page.waitForFunction(() => document.activeElement?.textContent?.includes('Заархивировать всё'));
  assert.equal(await settings.evaluate((element) => element.inert), false);
});

for (const theme of ['light', 'dark']) {
  test(`footer responds to added and removed content without scrolling — ${theme}`, async (t) => {
    const page = await setup(t, { theme });
    await openNew(page);
    await modal(page).locator('.md-editor__styled[contenteditable="true"]').waitFor();
    await page.waitForFunction(() => !document.querySelector('.modal-wrapper--open .modal')?.classList.contains('modal--footer-fade'));
    await modal(page).locator('.modal-content').evaluate((content) => {
      const extra = document.createElement('div');
      extra.dataset.layoutProbe = '';
      extra.style.height = '2000px';
      extra.style.flexShrink = '0';
      content.prepend(extra);
    });
    await page.waitForFunction(() => document.querySelector('.modal-wrapper--open .modal')?.classList.contains('modal--footer-fade'));
    await modal(page).locator('[data-layout-probe]').evaluate((extra) => extra.remove());
    await page.waitForFunction(() => !document.querySelector('.modal-wrapper--open .modal')?.classList.contains('modal--footer-fade'));
  });
}
