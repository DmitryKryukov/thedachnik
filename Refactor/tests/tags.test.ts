import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTagList, parseTagText, resolveTagDraft, mergeTagLists } from '../src/utils/tags';
import { isValidTask, parseTask, loadTasksFromStorage, saveTasksToStorage } from '../src/utils/storage';
import { loadNewTaskDraft, saveNewTaskDraft, clearNewTaskDraft, NEW_TASK_DRAFT_STORAGE_KEY } from '../src/utils/newTaskDraftStorage';
import { parseBoard, serializeBoard } from '../src/utils/boardStorage';

const storage = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  },
});

for (const [name, input, expected] of [
  ['обычный список', 'alpha,beta', ['alpha', 'beta']],
  ['пустой текст', '', []],
  ['пробелы и повторные разделители', ' , alpha, , beta ,, alpha, ', ['alpha', 'beta']],
  ['кириллица и эмодзи', ' работа, 🧑‍💻, работа, срочно ', ['работа', '🧑‍💻', 'срочно']],
  ['внутренние пробелы', ' дизайн  система , UX research ', ['дизайн  система', 'UX research']],
  ['регистр сохраняется', 'UI,ui,UI', ['UI', 'ui']],
  ['только запятая — разделитель', '#tag;second / third', ['#tag;second / third']],
  ['переносы вокруг значений', '\nalpha,\r\nbeta\t,', ['alpha', 'beta']],
] as const) {
  test(`parseTagText: ${name}`, () => assert.deepEqual(parseTagText(input), expected));
}

test('нормализация сохраняет порядок и не меняет исходный массив', () => {
  const tags = Object.freeze([' beta ', 'alpha', 'beta', '', '  ']);
  assert.deepEqual(normalizeTagList(tags), ['beta', 'alpha']);
  assert.equal(tags[0], ' beta ');
});

test('снимок включает последний тэг без запятой', () => {
  assert.deepEqual(resolveTagDraft(['alpha'], ' beta '), ['alpha', 'beta']);
});

test('снимок включает незавершённую правку и сохраняет позицию', () => {
  assert.deepEqual(resolveTagDraft(['alpha', 'beta', 'gamma'], '', { index: 1, text: 'renamed' }), ['alpha', 'renamed', 'gamma']);
});

test('снимок разбивает правку на несколько тэгов и схлопывает дубли', () => {
  assert.deepEqual(resolveTagDraft(['alpha', 'beta', 'gamma'], '', { index: 1, text: 'alpha, new, gamma, new' }), ['alpha', 'new', 'gamma']);
});

test('пустая правка удаляет тэг, включая последний', () => {
  assert.deepEqual(resolveTagDraft(['alpha', 'beta'], '', { index: 1, text: ' , ' }), ['alpha']);
  assert.deepEqual(resolveTagDraft(['alpha'], '', { index: 0, text: '' }), []);
});

test('снимок объединяет правку с отложенным вводом без потери данных', () => {
  assert.deepEqual(resolveTagDraft(['alpha', 'beta'], 'delta, alpha', { index: 1, text: 'gamma' }), ['alpha', 'gamma', 'delta']);
});

test('слияние задач сохраняет тэги цели первыми', () => {
  assert.deepEqual(mergeTagLists([' target ', 'shared'], ['shared', 'dragged', ' ']), ['target', 'shared', 'dragged']);
});

const task = {
  id: 'tag-task', title: 'Tag QA', description: '', status: 'Open',
  createdAt: '2026-10-22T00:00:00.000Z', trackId: 'qa',
  tags: [' alpha ', '', 'beta', 'alpha', '  '],
};
const tracks = [{ id: 'qa', name: 'QA' }];

test('старые задачи с пустыми тэгами восстанавливаются и нормализуются', () => {
  assert.equal(isValidTask(task), true);
  assert.deepEqual(parseTask(task).tags, ['alpha', 'beta']);
  assert.equal(isValidTask({ ...task, tags: [42] }), false);
});

test('задача без тэгов поддерживается', () => {
  assert.equal(isValidTask({ ...task, tags: undefined }), true);
  assert.equal(parseTask({ ...task, tags: undefined }).tags, undefined);
});

test('тэги проходят запись и чтение localStorage задач', () => {
  saveTasksToStorage([parseTask(task)]);
  assert.deepEqual(loadTasksFromStorage(tracks)[0].tags, ['alpha', 'beta']);
});

test('экспорт и импорт доски сохраняют порядок и нормализацию тэгов', () => {
  const board = parseBoard(serializeBoard(tracks, [parseTask(task)]));
  assert.deepEqual(board?.tasks[0].tags, ['alpha', 'beta']);
  const legacy = parseBoard(JSON.stringify({ tracks, tasks: [task] }));
  assert.equal(legacy?.tasks.length, 1);
  assert.deepEqual(legacy?.tasks[0].tags, ['alpha', 'beta']);
});

test('черновик нормализуется при сохранении и восстановлении', () => {
  saveNewTaskDraft({ title: '', description: '', tags: [' alpha ', 'alpha', '', 'beta'] });
  assert.deepEqual(JSON.parse(storage.get(NEW_TASK_DRAFT_STORAGE_KEY)!).tags, ['alpha', 'beta']);
  assert.deepEqual(loadNewTaskDraft()?.tags, ['alpha', 'beta']);
});

test('нестроковые значения старого черновика не ломают восстановление', () => {
  storage.set(NEW_TASK_DRAFT_STORAGE_KEY, JSON.stringify({ title: '', tags: [' alpha ', null, 7, '', 'alpha'] }));
  assert.deepEqual(loadNewTaskDraft()?.tags, ['alpha']);
  clearNewTaskDraft();
  assert.equal(loadNewTaskDraft(), null);
});
