import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserFixture, readStoredBoard } from './helpers/browser.mjs';

function task(id, trackId) {
  return { id, title: id, trackId, description: '', status: 'Open', createdAt: '2026-10-22T00:00:00Z', tags: ['длинный тэг '.repeat(30).trim()] };
}

const initialTasks = [task('moving', 'A'), task('a1', 'A'), task('a2', 'A'), task('b1', 'B'), task('b2', 'B')];

const { setup } = createBrowserFixture({
  tasks: initialTasks, username: 'Drag QA', storage: 'legacy', readySelector: '[data-task-id]',
  tracks: [{ id: 'A', name: 'A', color: 'blue' }, { id: 'B', name: 'B', color: 'violet' }, { id: 'empty', name: 'empty' }],
});

async function order(page, trackId) {
  return page.locator(`[data-track-id="${trackId}"] [data-task-id]`).evaluateAll((els) => els.map((el) => el.dataset.taskId));
}

async function drag(page, id, trackId, { beforeId, modifiers = [], cancel = false } = {}) {
  const title = page.locator(`[data-task-id="${id}"] .task__title`);
  await title.hover(); // Playwright ждёт, пока закончатся сдвиги карточек.
  const source = await title.boundingBox();
  const track = page.locator(`[data-track-id="${trackId}"]`);
  const target = await track.boundingBox();
  const remaining = track.locator(`[data-task-id]:not([data-task-id="${id}"])`);
  let y;
  if (beforeId) {
    const before = await track.locator(`[data-task-id="${beforeId}"]`).boundingBox();
    y = before.y + 3;
  } else if (await remaining.count()) {
    const last = await remaining.last().boundingBox();
    y = Math.min(last.y + last.height + 40, target.y + target.height - 70);
  } else {
    const header = await track.locator('.track__header').boundingBox();
    y = header.y + header.height + 60;
  }
  const x = source.x + Math.min(70, source.width / 2);
  const startY = source.y + source.height / 2;
  await page.mouse.move(x, startY);
  await page.mouse.down();
  await page.mouse.move(x + 10, startY);
  for (const key of modifiers) await page.keyboard.down(key);
  await page.mouse.move(target.x + target.width / 2, y, { steps: 10 });
  await page.mouse.move(target.x + target.width / 2, y + 1);
  await page.locator('.drag-ghost').waitFor();
  if (cancel) await page.keyboard.press('Escape');
  await page.mouse.up();
  for (const key of modifiers) await page.keyboard.up(key);
  await page.locator('.drag-ghost').waitFor({ state: 'detached' });
  assert.equal(await page.locator('.modal-wrapper--open').count(), 0, 'драг не открывает задачу');
}

for (const theme of ['light', 'dark']) {
  for (const motion of [false, true]) {
    test(`повторные переносы A → B → A в конец: ${theme}, motion=${motion}`, async (t) => {
      const page = await setup(t, { theme, motion });
      for (const trackId of ['B', 'A', 'B', 'A']) {
        await drag(page, 'moving', trackId);
        assert.deepEqual(await order(page, trackId), trackId === 'A' ? ['a1', 'a2', 'moving'] : ['b1', 'b2', 'moving']);
        assert.equal(await page.locator(`[data-track-id="${trackId}"] [data-task-id="moving"]`).count(), 1);
      }
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.locator('[data-task-id="moving"]').waitFor();
      assert.deepEqual(await order(page, 'A'), ['a1', 'a2', 'moving']);
    });
  }
}

test('последняя задача общего массива переносится в пустой трек и обратно', async (t) => {
  const page = await setup(t, { tasks: [task('a', 'A'), task('b', 'B'), task('moving', 'A')] });
  await drag(page, 'moving', 'empty');
  assert.deepEqual(await order(page, 'empty'), ['moving']);
  await drag(page, 'moving', 'B');
  assert.deepEqual(await order(page, 'B'), ['b', 'moving']);
  await drag(page, 'moving', 'empty');
  assert.deepEqual(await order(page, 'empty'), ['moving']);
});

test('внутри трека доступны начало, середина и конец', async (t) => {
  const page = await setup(t);
  await drag(page, 'moving', 'A');
  assert.deepEqual(await order(page, 'A'), ['a1', 'a2', 'moving']);
  await drag(page, 'moving', 'A', { beforeId: 'a2' });
  assert.deepEqual(await order(page, 'A'), ['a1', 'moving', 'a2']);
  await drag(page, 'moving', 'A', { beforeId: 'a1' });
  assert.deepEqual(await order(page, 'A'), ['moving', 'a1', 'a2']);
});

test('бросок туда же и Escape не создают пустые шаги undo; redo возвращает перенос', async (t) => {
  const page = await setup(t, { tasks: [task('a1', 'A'), task('a2', 'A'), task('b1', 'B')] });
  await drag(page, 'a1', 'B');
  await drag(page, 'a2', 'A'); // Единственная задача трека, но не последняя в общем массиве.
  await page.keyboard.press('Control+KeyZ');
  assert.deepEqual(await order(page, 'A'), ['a1', 'a2']);
  await page.keyboard.press('Control+Shift+KeyZ');
  assert.deepEqual(await order(page, 'B'), ['b1', 'a1']);
  await drag(page, 'a1', 'A', { cancel: true });
  assert.deepEqual(await order(page, 'B'), ['b1', 'a1']);
  await page.keyboard.press('Control+KeyZ');
  assert.deepEqual(await order(page, 'A'), ['a1', 'a2']);
});

test('выключенные Alt-дублирование и Shift-слияние оставляют обычный перенос в конец', async (t) => {
  const page = await setup(t, { settings: { dk_alt_duplicate_enabled: false, dk_shift_merge_enabled: false } });
  await drag(page, 'moving', 'B', { modifiers: ['Alt'] });
  assert.deepEqual(await order(page, 'B'), ['b1', 'b2', 'moving']);
  await drag(page, 'moving', 'A', { modifiers: ['Shift'] });
  assert.deepEqual(await order(page, 'A'), ['a1', 'a2', 'moving']);
  assert.equal(await page.locator('[data-task-id]').count(), initialTasks.length);
});

test('перенос в трек с автозавершением при «Скрывать завершённые» — в начало', async (t) => {
  const page = await setup(t, {
    settings: { dk_hide_completed: true },
    tracks: [{ id: 'A', name: 'A' }, { id: 'B', name: 'B', completeOnMove: true }],
    tasks: [task('moving', 'A'), task('b1', 'B'), task('b2', 'B')],
  });
  await drag(page, 'moving', 'B');
  const stored = await readStoredBoard(page);
  assert.equal(stored.tasks.find((x) => x.id === 'moving').status, 'Closed', 'автозавершение сработало в той же undo-точке');
  assert.equal(stored.tasks.findIndex((x) => x.id === 'moving') < stored.tasks.findIndex((x) => x.id === 'b1'), true, 'задача стоит в начале трека-цели');
});
