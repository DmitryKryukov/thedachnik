import test from 'node:test';
import assert from 'node:assert/strict';
import { TaskStatus, type ITask, type TaskCut } from '../src/types/task';
import {
  applyCutAddValue,
  applyCutDuplicate,
  applyCutMove,
  applySortInSection,
  buildCutInstances,
  buildCutSections,
  buildCutTotals,
  CUT_NONE_KEY,
  changeCutValue,
  matchesCut,
  tagSectionKey,
  tagSectionValue,
  typeSectionKey,
  cutSectionValue,
  assigneeSectionKey,
  assigneeSectionValue,
  trackSortComparators,
  type CutSection,
} from '../src/utils/taskCuts';
import type { IType } from '../src/types/type';
import type { IAssignee } from '../src/types/assignee';

function task(id: string, fields: Partial<ITask> = {}): ITask {
  return {
    id,
    trackId: 'A',
    title: id,
    description: '',
    status: TaskStatus.Open,
    createdAt: new Date('2026-10-22T00:00:00Z'),
    ...fields,
  };
}

const t = ((key: string) => {
  const dict: Record<string, string> = {
    'cut.withoutAssignee': 'Без исполнителя',
    'cut.withoutTags': 'Без тегов',
    'cut.withoutType': 'Без типа',
  };
  return dict[key] ?? key;
}) as never;

const tracks = [
  { id: 'A', name: 'Трек А' },
  { id: 'B', name: 'Трек Б' },
];

// Дефолтный справочник исполнителей для хелпера section().
const PEOPLE: IAssignee[] = [
  { id: 'asya', name: 'Ася', color: 'pink' },
  { id: 'vlad', name: 'Влад', color: 'red' },
  { id: 'olya', name: 'Оля', color: 'cyan' },
  { id: 'dima', name: 'Дима', color: 'green' },
];

function section(cut: TaskCut, key: string, tasks: ITask[] = [], types: IType[] = [],
  assignees?: IAssignee[]): CutSection {
  // Теги, типы и исполнители — сущности: набор секций собирается из
  // сущностей (идентичность — имя или id), порядок появления.
  const sections = buildCutSections(cut, tracks, t,
    cut === 'tag'
      ? [...new Set(tasks.flatMap((item) => item.tags ?? []))].map((name) => ({ name }))
      : undefined,
    cut === 'type' ? types : undefined,
    cut === 'assignee' ? (assignees ?? PEOPLE) : undefined);
  const resolvedKey = cut === 'tag' && key !== CUT_NONE_KEY ? tagSectionKey(key)
    : cut === 'type' && key !== CUT_NONE_KEY ? typeSectionKey(key)
    : cut === 'assignee' && key !== CUT_NONE_KEY ? assigneeSectionKey(key) : key;
  const found = sections.find((item) => item.key === resolvedKey);
  assert.ok(found, `секция ${key} существует в разрезе ${cut}`);
  return found;
}

test('набор секций: «Без …» первая, справочники в порядке словаря', () => {
  const people: IAssignee[] = [
    { id: 'asya', name: 'Ася', color: 'pink' },
    { id: 'vlad', name: 'Влад', color: 'red' },
    { id: 'olya', name: 'Оля', color: 'cyan' },
    { id: 'dima', name: 'Дима', color: 'green' },
  ];
  const assignee = buildCutSections('assignee', tracks, t, [], [], people).map((s) => s.key);
  assert.deepEqual(
    assignee,
    [CUT_NONE_KEY, assigneeSectionKey('asya'), assigneeSectionKey('vlad'), assigneeSectionKey('olya'), assigneeSectionKey('dima')],
    'исполнитель опционален — «Без исполнителя» первая, далее справочник в порядке ленты',
  );

  const types = [{ name: 'Эпик' }, { name: 'Токены' }, { name: 'Документация' }];
  const type = buildCutSections('type', tracks, t, undefined, types).map((s) => s.key);
  assert.deepEqual(
    type,
    [CUT_NONE_KEY, typeSectionKey('Эпик'), typeSectionKey('Токены'), typeSectionKey('Документация')],
    'тип опционален — «Без типа» первая, далее справочник в порядке ленты',
  );

  const tag = buildCutSections('tag', tracks, t).map((s) => s.key);
  assert.deepEqual(tag, [CUT_NONE_KEY]);
});

test('секции тегов строятся из сущностей: порядок ручной, ключ свёрнут по регистру', () => {
  const tags = [{ name: 'Релиз' }, { name: 'дизайн' }, { name: 'Интерфейс' }, { name: 'Архив', archived: true }];
  const sections = buildCutSections('tag', tracks, t, tags);
  assert.deepEqual(
    sections.map((s) => [s.key, s.title]),
    [
      [CUT_NONE_KEY, 'Без тегов'],
      [tagSectionKey('Релиз'), 'Релиз'],
      [tagSectionKey('дизайн'), 'дизайн'],
      [tagSectionKey('Интерфейс'), 'Интерфейс'],
    ],
    'ключ — lowercase имени сущности, заголовок — каноническое написание, порядок — порядок сущностей, архив не строится',
  );
  // Задачи с тегами в любом регистре попадают в секцию сущности.
  const tasks = [task('a', { tags: ['РЕЛИЗ'] })];
  const instances = buildCutInstances('tag', sections, tasks);
  assert.deepEqual(instances.get(tagSectionKey('Релиз'))?.map((x) => x.id), ['a']);
});

test('секции типов строятся из сущностей: порядок ручной, ключ свёрнут по регистру', () => {
  const types = [{ name: 'Релиз' }, { name: 'дизайн' }, { name: 'Интерфейс' }, { name: 'Архив', archived: true }];
  const sections = buildCutSections('type', tracks, t, undefined, types);
  assert.deepEqual(
    sections.map((s) => [s.key, s.title]),
    [
      [CUT_NONE_KEY, 'Без типа'],
      [typeSectionKey('Релиз'), 'Релиз'],
      [typeSectionKey('дизайн'), 'дизайн'],
      [typeSectionKey('Интерфейс'), 'Интерфейс'],
    ],
    'ключ — lowercase имени сущности, заголовок — каноническое написание, порядок — порядок сущностей, архив не строится',
  );
  // Задачи с типом в любом регистре попадают в секцию сущности.
  const tasks = [task('a', { type: 'РЕЛИЗ' })];
  const instances = buildCutInstances('type', sections, tasks);
  assert.deepEqual(instances.get(typeSectionKey('Релиз'))?.map((x) => x.id), ['a']);
});

test('дубли: задача с несколькими исполнителями видима в каждой секции', () => {
  const cut = 'assignee';
  const people: IAssignee[] = [
    { id: 'asya', name: 'Ася', color: 'pink' },
    { id: 'vlad', name: 'Влад', color: 'red' },
  ];
  const sections = buildCutSections(cut, tracks, t, [], [], people);
  const tasks = [
    task('multi', { assignees: ['asya', 'vlad'] }),
    task('empty', {}),
  ];
  const instances = buildCutInstances(cut, sections, tasks);
  assert.deepEqual(instances.get(assigneeSectionKey('asya'))?.map((x) => x.id), ['multi']);
  assert.deepEqual(instances.get(assigneeSectionKey('vlad'))?.map((x) => x.id), ['multi']);
  assert.deepEqual(instances.get(CUT_NONE_KEY)?.map((x) => x.id), ['empty']);

  const totals = buildCutTotals(cut, sections, tasks);
  assert.equal(totals.get(assigneeSectionKey('asya')), 1);
  assert.equal(totals.get(assigneeSectionKey('vlad')), 1);
  assert.equal(totals.get(CUT_NONE_KEY), 1);
});

test('задача без типа видима только в секции «Без типа»', () => {
  const cut = 'type';
  const types = [{ name: 'Документация' }, { name: 'Эпик' }];
  const sections = buildCutSections(cut, tracks, t, undefined, types);
  const tasks = [task('typeless', {}), task('typed', { type: 'Документация' })];
  const instances = buildCutInstances(cut, sections, tasks);
  assert.deepEqual(instances.get(CUT_NONE_KEY)?.map((x) => x.id), ['typeless']);
  assert.deepEqual(instances.get(typeSectionKey('Документация'))?.map((x) => x.id), ['typed']);
  assert.deepEqual(instances.get(typeSectionKey('Эпик')), [], 'у бестиповой задачи нет других типов');

  const totals = buildCutTotals(cut, sections, tasks);
  assert.equal(totals.get(CUT_NONE_KEY), 1);
  assert.equal(totals.get(typeSectionKey('Документация')), 1);
  assert.equal(totals.get(typeSectionKey('Эпик')), 0);
});

test('перенос в другую секцию: значение источника удаляется, цель добавляется', () => {
  const cut = 'assignee';
  const from = section(cut, 'asya');
  const to = section(cut, 'olya');
  const before = [
    task('a1', { assignees: ['olya'] }),
    task('a2', { assignees: ['olya'] }),
    task('a3', { assignees: ['asya'] }),
    task('moving', { assignees: ['asya'], trackId: 'B' }),
  ];
  const after = applyCutMove(before, 'moving', cut, from, to, 1);
  assert.deepEqual(
    after.find((x) => x.id === 'moving')?.assignees,
    ['olya'],
    'Ася удалена, Оля добавлена',
  );
  assert.equal(after.find((x) => x.id === 'moving')?.trackId, 'B', 'trackId не трогается');
  // Физическая вставка по якорю: между a1 и a2 — там, где показан гэп.
  assert.deepEqual(
    after.map((x) => x.id),
    ['a1', 'moving', 'a2', 'a3'],
  );
});

test('перенос на «Без …»: единственное значение чистит поле целиком', () => {
  const cut = 'tag';
  const tasks = [task('moving', { tags: ['релиз'] })];
  const from = section(cut, 'релиз', tasks);
  const to = section(cut, CUT_NONE_KEY);
  const before = [task('moving', { tags: ['релиз'] })];
  const after = applyCutMove(before, 'moving', cut, from, to, 0);
  assert.equal(after.find((x) => x.id === 'moving')?.tags, undefined);
  assert.ok(matchesCut(after[0], cut, CUT_NONE_KEY));
});

test('перенос на «Без типа» стирает поле, обратно в тип — назначает', () => {
  const cut = 'type';
  const types = [{ name: 'Документация' }, { name: 'Эпик' }];
  const typed = task('moving', { type: 'Документация' });
  const from = section(cut, 'Документация', [typed], types);
  const to = section(cut, CUT_NONE_KEY);
  const after = applyCutMove([typed], 'moving', cut, from, to, 0);
  assert.equal(after.find((x) => x.id === 'moving')?.type, undefined);
  assert.ok(matchesCut(after[0], cut, CUT_NONE_KEY));

  const back = applyCutMove(after, 'moving', cut, null, section(cut, 'Эпик', [], types), 0);
  assert.equal(back.find((x) => x.id === 'moving')?.type, 'Эпик');
});

test('перенос на «Без …» при нескольких значениях удаляет только инстанс', () => {
  const cut = 'assignee';
  const from = section(cut, 'asya');
  const to = section(cut, CUT_NONE_KEY);
  const before = [task('moving', { assignees: ['asya', 'vlad'] })];
  const after = applyCutMove(before, 'moving', cut, from, to, 0);
  assert.deepEqual(after.find((x) => x.id === 'moving')?.assignees, ['vlad']);
});

test('бросок на секцию, где задача уже есть, только удаляет значение источника', () => {
  const cut = 'assignee';
  const from = section(cut, 'asya');
  const to = section(cut, 'vlad');
  const before = [
    task('a1', { assignees: ['vlad'] }),
    task('moving', { assignees: ['asya', 'vlad'] }),
  ];
  const after = applyCutMove(before, 'moving', cut, from, to, 0);
  assert.deepEqual(after.find((x) => x.id === 'moving')?.assignees, ['vlad']);
  assert.deepEqual(
    after.map((x) => x.id),
    before.map((x) => x.id),
    'оставшийся инстанс не двигается',
  );
});

test('дроп на свою секцию и no-op возвращают исходный массив', () => {
  const cut = 'assignee';
  const asya = section(cut, 'asya');
  const before = [task('moving', { assignees: ['asya'] })];
  assert.equal(applyCutMove(before, 'moving', cut, asya, asya, 0), before);

  // Фокус-драг без источника на секцию, где задача уже есть, — ничего не меняет.
  const to = section(cut, CUT_NONE_KEY);
  const empty = [task('moving', {})];
  assert.equal(applyCutMove(empty, 'moving', cut, null, to, 0), empty);
});

test('смена типа — замена идентификатора, «Без типа» стирает поле', () => {
  const cut = 'type';
  const types = [{ name: 'Документация' }, { name: 'Эпик' }];
  const docs = section(cut, 'Документация', [], types);
  const epic = section(cut, 'Эпик', [], types);
  const moving = task('moving', { type: 'Документация' });

  const replaced = changeCutValue(moving, cut, docs, epic);
  assert.equal(replaced.type, 'Эпик');

  // Задача без type в хранилище — «Без типа»: матчится только с
  // постоянной секцией отсутствующего значения.
  assert.ok(matchesCut(task('empty', {}), cut, CUT_NONE_KEY));
  assert.ok(!matchesCut(task('empty', {}), cut, typeSectionKey('Эпик')));
  assert.ok(!matchesCut(task('empty', {}), cut, typeSectionKey('Документация')));

  // Фокус-дроп без источника на «Документацию» задачи без type — замена.
  const fromDefault = applyCutMove([task('empty', {})], 'empty', cut, null, docs, 0);
  assert.equal(fromDefault.find((x) => x.id === 'empty')?.type, 'Документация');

  // changeCutValue с целью «Без типа» стирает поле, no-op при пустом.
  const noneSection = section(cut, CUT_NONE_KEY);
  assert.equal(changeCutValue(task('typed', { type: 'Документация' }), cut, docs, noneSection).type, undefined);
  const typeless = task('empty', {});
  assert.equal(changeCutValue(typeless, cut, null, noneSection), typeless);

  // Фокус-дроп на секцию, где задача уже есть («Без типа») — no-op.
  const unchanged = [task('empty', {})];
  const noneTarget: CutSection | null = null;
  assert.equal(
    applyCutMove(unchanged, 'empty', cut, noneTarget, section(cut, CUT_NONE_KEY), 0),
    unchanged,
    'no-op возвращает исходный массив',
  );
});

test('теги матчятся без учёта регистра, добавляется каноническое написание', () => {
  const cut = 'tag';
  const source: CutSection = { key: 'дизайн', title: 'Дизайн' };
  const target: CutSection = { key: 'релиз', title: 'Релиз' };
  const moving = task('moving', { tags: ['Дизайн'] });
  const after = applyCutMove([moving], 'moving', cut, source, target, 0);
  assert.deepEqual(after.find((x) => x.id === 'moving')?.tags, ['Релиз']);
});

test('альт-дубль в разрезе: копия с семантикой инстанса вставляется по якорю', () => {
  const cut = 'assignee';
  const from = section(cut, 'asya');
  const to = section(cut, 'olya');
  const before = [
    task('a1', { assignees: ['olya'] }),
    task('a2', { assignees: ['olya'] }),
    task('moving', { assignees: ['asya'] }),
  ];
  const duplicate = { ...task('dup', { assignees: ['asya'] }) };
  const after = applyCutDuplicate(before, duplicate, cut, from, to, 1);
  const dup = after.find((x) => x.id === 'dup');
  assert.deepEqual(dup?.assignees, ['olya'], 'источник удалён, цель добавлена');
  assert.equal(dup?.trackId, 'A');
  assert.deepEqual(
    after.map((x) => x.id),
    ['a1', 'dup', 'a2', 'moving'],
    'оригинал не двигается',
  );
});

test('альт-дубль на свою секцию копирует как есть', () => {
  const cut = 'assignee';
  const asya = section(cut, 'asya');
  const before = [task('moving', { assignees: ['asya'] })];
  const duplicate = task('dup', { assignees: ['asya'] });
  const after = applyCutDuplicate(before, duplicate, cut, asya, asya, 0);
  assert.deepEqual(after.find((x) => x.id === 'dup')?.assignees, ['asya']);
});

test('сортировка секции одноразово переупорядочивает задачи в хранилище', () => {
  const cut = 'assignee';
  const before = [
    task('v1', { assignees: ['vlad'], title: 'В' }),
    task('a1', { assignees: ['asya'], title: 'А' }),
    task('a2', { assignees: ['asya'], title: 'Б' }),
  ];
  const after = applySortInSection(before, cut, assigneeSectionKey('asya'), 'alpha');
  assert.deepEqual(
    after.map((x) => x.title),
    ['В', 'А', 'Б'],
    'сортируются только задачи секции, остальные остаются на местах',
  );
  assert.equal(applySortInSection(before, cut, assigneeSectionKey('olya'), 'alpha'), before, 'меньше двух задач — без изменений');
});

test('команд-добавление: значение цели добавляется, существующие остаются, порядок не меняется', () => {
  const cut = 'assignee';
  const target = section(cut, 'olya', [
    task('moving', { assignees: ['asya'] }),
  ]);
  const before = [
    task('a1', { assignees: ['asya'] }),
    task('moving', { assignees: ['asya'] }),
  ];
  const after = applyCutAddValue(before, 'moving', cut, target);
  const moving = after.find((x) => x.id === 'moving');
  assert.deepEqual(moving?.assignees, ['asya', 'olya'], 'источник сохранён, цель добавлена');
  assert.deepEqual(
    after.map((x) => x.id),
    ['a1', 'moving'],
    'физического переупорядочивания нет',
  );
});

test('команд-добавление тэга: добавляется каноническое написание секции', () => {
  const cut = 'tag';
  const tasks = [
    task('a1', { tags: ['Релиз'] }),
    task('moving', { tags: ['Дизайн'] }),
  ];
  const target = section(cut, 'релиз', tasks);
  const after = applyCutAddValue(tasks, 'moving', cut, target);
  assert.deepEqual(after.find((x) => x.id === 'moving')?.tags, ['Дизайн', 'Релиз']);
});

test('команд-добавление значения, которое уже есть, — no-op (исходный массив)', () => {
  const cut = 'assignee';
  const tasks = [task('moving', { assignees: ['asya', 'olya'] })];
  const target = section(cut, 'olya', tasks);
  assert.equal(applyCutAddValue(tasks, 'moving', cut, target), tasks);
});

test('команд-добавление на «Без …» — no-op', () => {
  const cut = 'assignee';
  const tasks = [task('moving', { assignees: ['asya'] })];
  const target = section(cut, CUT_NONE_KEY, tasks);
  assert.equal(applyCutAddValue(tasks, 'moving', cut, target), tasks);
});

test('команд-добавление несуществующей задачи — no-op', () => {
  const cut = 'assignee';
  const tasks = [task('a1', { assignees: ['asya'] })];
  const target = section(cut, 'olya', tasks);
  assert.equal(applyCutAddValue(tasks, 'ghost', cut, target), tasks);
});


test('теги none и empty: имеют собственные секции без коллизии с пустым значением', () => {
  const tasks = [
    task('none', { tags: ['None'] }),
    task('namespace', { tags: ['empty:', 'tag:none'] }),
    task('empty'),
  ];
  const sections = buildCutSections('tag', tracks, t,
    [{ name: 'None' }, { name: 'empty:' }, { name: 'tag:none' }]);
  assert.equal(new Set(sections.map((section) => section.key)).size, sections.length);
  const instances = buildCutInstances('tag', sections, tasks);
  const totals = buildCutTotals('tag', sections, tasks);
  for (const [key, id] of [
    [CUT_NONE_KEY, 'empty'],
    [tagSectionKey('none'), 'none'],
    [tagSectionKey('empty:'), 'namespace'],
    [tagSectionKey('tag:none'), 'namespace'],
  ]) {
    assert.deepEqual(instances.get(key)?.map((item) => item.id), [id]);
    assert.equal(totals.get(key), 1);
  }
  const none = sections.find((section) => section.key === tagSectionKey('none'))!;
  const moved = applyCutMove(tasks, 'none', 'tag', none, { key: CUT_NONE_KEY, title: 'Без тегов' });
  assert.equal(moved.find((item) => item.id === 'none')?.tags, undefined);
  assert.equal(tagSectionValue(tagSectionKey('tag:None')), 'tag:none');
  assert.equal(cutSectionValue('tag', CUT_NONE_KEY), null);
});

test('legacy plain section keys и кодированные ключи дают одинаковые проекции и операции', () => {
  const tasks = [task('a', { tags: ['Релиз', 'релиз'] })];
  const legacy = [{ key: 'релиз', title: 'Релиз' }];
  const encoded = [{ key: tagSectionKey('релиз'), title: 'Релиз' }];
  assert.deepEqual(buildCutInstances('tag', legacy, tasks).get('релиз'), tasks);
  assert.equal(buildCutTotals('tag', encoded, tasks).get(encoded[0].key), 1);
  assert.ok(matchesCut(tasks[0], 'tag', 'РЕЛИЗ'));
  assert.equal(applyCutMove(tasks, 'a', 'tag', legacy[0], encoded[0]), tasks);
});

test('задача с исполнителем вне справочника не попадает ни в одну секцию', () => {
  // Codec гарантирует отсутствие сирот; на уровне проекции неизвестный id
  // не матчится ни с сущностной секцией, ни с «Без исполнителя».
  const tasks = [task('ghost', { assignees: ['unknown-id'] }), task('empty')];
  const sections = buildCutSections('assignee', tracks, t, [], [], []);
  const instances = buildCutInstances('assignee', sections, tasks);
  assert.deepEqual(instances.get(CUT_NONE_KEY)?.map((item) => item.id), ['empty']);
  assert.equal(instances.get(assigneeSectionKey('unknown-id')), undefined);
});

test('сначала новые и сначала старые соответствуют датам, сортировка не мутирует задачи', () => {
  const older = task('older', { createdAt: new Date('2026-10-21') });
  const newer = task('newer', { createdAt: new Date('2026-10-24') });
  const before = [older, newer];
  assert.deepEqual([...before].sort(trackSortComparators.new).map((item) => item.id), ['newer', 'older']);
  assert.deepEqual([...before].sort(trackSortComparators.old).map((item) => item.id), ['older', 'newer']);
  assert.deepEqual(before.map((item) => item.id), ['older', 'newer']);
});

test('однофамильцы — две сущности: колонки различаются по id, перенос точечный', () => {
  // Имена могут повторяться: identity — id, поэтому две «Аси» — две
  // колонки, и перенос между ними меняет только свой id.
  const asyaOne: IAssignee = { id: 'asya-1', name: 'Ася', color: 'pink' };
  const asyaTwo: IAssignee = { id: 'asya-2', name: 'Ася' };
  const both = [task('moving', { assignees: ['asya-1', 'asya-2'] })];
  const first = section('assignee', 'asya-1', both, [], [asyaOne, asyaTwo]);
  const second = section('assignee', 'asya-2', both, [], [asyaOne, asyaTwo]);
  assert.notEqual(first.key, second.key, 'ключи разных сущностей с одним именем различны');
  const instances = buildCutInstances('assignee', buildCutSections('assignee', tracks, t, [], [], [asyaOne, asyaTwo]), both);
  assert.deepEqual(instances.get(first.key), both);
  assert.deepEqual(instances.get(second.key), both);

  const target = section('assignee', 'olya', both, [], [{ id: 'olya', name: 'Оля' }]);
  const moved = applyCutMove(both, 'moving', 'assignee', first, target);
  assert.deepEqual(moved[0].assignees, ['asya-2', 'olya'], 'удаляется только исполнитель исходного инстанса');
  assert.deepEqual(both[0].assignees, ['asya-1', 'asya-2'], 'исходный снимок неизменён');

  // Дроп на колонку тёзки удаляет значение источника — id остаётся один.
  const joined = applyCutMove(both, 'moving', 'assignee', first, second);
  assert.deepEqual(joined[0].assignees, ['asya-2'], 'в колонке-цели значение уже есть');

  const onlySecond = [task('moving', { assignees: ['asya-2'] })];
  const added = applyCutAddValue(onlySecond, 'moving', 'assignee', first);
  assert.deepEqual(added[0].assignees, ['asya-2', 'asya-1'], 'добавляется id цели');
});

test('любые UTF-16 теги получают обратимые уникальные ключи без изменения обычных ключей', () => {
  const tags = ['\ud800', '\udc00', 'A\ud800Z', '%ud800', '%udc00', '%u0061%ud800%u007a', 'tag:%ud800', '😀'];
  const tasks = tags.map((tag, index) => task(`utf-${index}`, { tags: [tag] }));
  const sections = buildCutSections('tag', tracks, t, tags.map((name) => ({ name })));
  const keys = tags.map(tagSectionKey);
  assert.equal(new Set(keys).size, tags.length);
  assert.equal(tagSectionKey('Релиз'), `tag:${encodeURIComponent('релиз')}`, 'обычный URI namespace сохранён');
  assert.equal(tagSectionKey('none'), 'tag:none');
  assert.equal(tagSectionKey('empty:'), 'tag:empty%3A');
  const instances = buildCutInstances('tag', sections, tasks);
  const totals = buildCutTotals('tag', sections, tasks);
  tags.forEach((tag, index) => {
    assert.equal(tagSectionValue(keys[index]), tag.toLowerCase());
    assert.ok(matchesCut(tasks[index], 'tag', keys[index]));
    assert.deepEqual(instances.get(keys[index])?.map((item) => item.id), [`utf-${index}`]);
    assert.equal(totals.get(keys[index]), 1);
  });

  const source = sections.find((section) => section.key === keys[0])!;
  const target = sections.find((section) => section.key === keys[1])!;
  const moved = applyCutMove(tasks, 'utf-0', 'tag', source, target);
  assert.deepEqual(moved.find((item) => item.id === 'utf-0')?.tags, ['\udc00']);
  const added = applyCutAddValue([task('empty')], 'empty', 'tag', source);
  assert.deepEqual(added[0].tags, ['\ud800']);
});

test('любые id исполнителей получают обратимые ключи, включая namespace-подобные и UTF-16', () => {
  // Id приходят из crypto.randomUUID, но модель допускает любые строки:
  // ключи секций должны кодировать их обратимо, без коллизий с «Без …».
  const ids = ['assignee:\ud800', 'assignee:%u0061%ud800', 'assignee:\udc00', 'empty:', '😀'];
  const people = ids.map((id) => ({ id, name: id }));
  const tasks = ids.map((id, index) => task(`utf-assignee-${index}`, { assignees: [id] }));
  const sections = buildCutSections('assignee', tracks, t, [], [], people);
  const keys = ids.map(assigneeSectionKey);
  assert.equal(new Set(keys).size, ids.length);
  const instances = buildCutInstances('assignee', sections, tasks);
  ids.forEach((id, index) => {
    assert.equal(assigneeSectionValue(keys[index]), id);
    assert.ok(matchesCut(tasks[index], 'assignee', keys[index]));
    assert.deepEqual(instances.get(keys[index])?.map((item) => item.id), [`utf-assignee-${index}`]);
  });
  const source = sections.find((section) => section.key === keys[0])!;
  const target = sections.find((section) => section.key === keys[2])!;
  const moved = applyCutMove(tasks, 'utf-assignee-0', 'assignee', source, target);
  assert.deepEqual(moved.find((item) => item.id === 'utf-assignee-0')?.assignees, ['assignee:\udc00']);
  const added = applyCutAddValue([task('empty')], 'empty', 'assignee', source);
  assert.deepEqual(added[0].assignees, ['assignee:\ud800']);
});


test('внутри своей секции можно менять порядок без изменения полей и дублей', () => {
  const types = [{ name: 'Новый компонент' }];
  for (const cut of ['assignee', 'tag', 'type'] as const) {
    const fields = { assignees: ['asya', 'vlad'], tags: ['Релиз', 'Дизайн'], type: 'Новый компонент' as const };
    const before = [task('moving', fields), task('middle', fields), task('last', fields)];
    const own = section(cut, cut === 'assignee' ? 'asya' : cut === 'tag' ? 'Релиз' : 'Новый компонент',
      before, types, [{ id: 'asya', name: 'Ася' }, { id: 'vlad', name: 'Влад' }]);
    const end = applyCutMove(before, 'moving', cut, own, own, 2);
    assert.deepEqual(end.map((item) => item.id), ['middle', 'last', 'moving']);
    assert.equal(end[2], before[0], 'поля и многозначные значения не переписываются');
    const middle = applyCutMove(end, 'moving', cut, own, own, 1);
    assert.deepEqual(middle.map((item) => item.id), ['middle', 'moving', 'last']);
    const start = applyCutMove(middle, 'moving', cut, own, own, 0);
    assert.deepEqual(start, before);
    assert.equal(applyCutMove(start, 'moving', cut, own, own, 0), start);
  }
});
