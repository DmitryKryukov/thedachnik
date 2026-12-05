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

import { startTaskEditorSession, taskEditorReducer, taskEditorCloseAction, taskEditorDraft } from '../src/components/Modals/taskEditorSession';


test('Escape from editing preserves a separately stored creation draft', () => {
  const draft = { title: 'Unfinished new task', description: 'keep me', tags: ['pending'] };
  saveNewTaskDraft(draft);
  const session = startTaskEditorSession(parseTask(task));
  assert.equal(taskEditorCloseAction(session, 'escape', true), 'close');
  assert.deepEqual(loadNewTaskDraft()?.tags, ['pending']);
  assert.equal(loadNewTaskDraft()?.title, draft.title);
  assert.equal(taskEditorCloseAction(startTaskEditorSession(null, draft), 'escape', true), 'discardCreation');
  clearNewTaskDraft();
});

test('task session preserves pending tags and description when its first save becomes editing', () => {
  let session = startTaskEditorSession(null, { title: '', description: 'Markdown **kept**', tags: ['committed'] });
  session = taskEditorReducer(session, { type: 'change', patch: { tags: ['committed', 'unfinished'] } });
  session = taskEditorReducer(session, { type: 'created' });
  assert.equal(session.mode, 'awaitingCreatedTask');
  assert.equal(taskEditorCloseAction(session, 'closeButton', true), 'close');
  session = taskEditorReducer(session, { type: 'receiveCreated', task: { ...parseTask(task), title: 'Generated name' } });
  assert.equal(session.mode, 'editing');
  assert.deepEqual(session.committedTags, ['committed']);
  assert.deepEqual(taskEditorDraft(session)?.tags, ['committed', 'unfinished']);
  assert.equal(taskEditorDraft(session)?.description, 'Markdown **kept**');
  assert.equal(taskEditorDraft(session)?.title, 'Generated name');
});

test('task session close reasons discard only creation and save only valid edits', () => {
  const creation = startTaskEditorSession(null);
  for (const reason of ['closeButton', 'overlay', 'headerDrag'] as const) {
    assert.equal(taskEditorCloseAction(creation, reason, true), 'persistCreation');
    assert.equal(taskEditorCloseAction(creation, reason, false), 'close');
    assert.equal(taskEditorCloseAction(startTaskEditorSession(parseTask(task)), reason, true), 'saveTask');
  }
  const invalidEdit = taskEditorReducer(startTaskEditorSession(parseTask(task)), { type: 'change', patch: { title: ' ' } });
  assert.equal(taskEditorDraft(invalidEdit), null);
  assert.equal(taskEditorCloseAction(invalidEdit, 'overlay', true), 'close');
});

test('section prefill overrides its own fields while preserving the rest of a saved draft', () => {
  const session = startTaskEditorSession(null, { title: 'Draft', description: 'Description', tags: ['old'], assignees: ['old user'] }, { tags: ['Section'], assignees: ['Section user'] });
  assert.deepEqual(taskEditorDraft(session)?.tags, ['Section']);
  assert.deepEqual(taskEditorDraft(session)?.assignees, ['Section user']);
  assert.equal(taskEditorDraft(session)?.title, 'Draft');
  assert.equal(taskEditorDraft(session)?.description, 'Description');
});
