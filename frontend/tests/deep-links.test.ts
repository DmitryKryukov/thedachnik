import test from 'node:test';
import assert from 'node:assert/strict';
import {
  basenameFrom,
  boardPathOf,
  canonicalPath,
  deepLinkSegment,
  isValidKey,
  parseDeepLinkPath,
  parseDeepLinkSegment,
  parseSelectionSegment,
  routerBasename,
  selectionPathOf,
  selectionSegmentOf,
  selectionShortId,
  slugify,
  taskPathOf,
} from '../src/utils/deepLink';
import fixtures from '../../tests/fixtures/translit.json';

test('слаги deep links совпадают с общими фикстурами транслита', () => {
  for (const item of fixtures.slugCases) {
    assert.equal(slugify(item.value, 'board'), item.slug, `слаг для «${item.value}»`);
  }
});

test('слаг: лимит 60 символов по границе слова, без висячего дефиса', () => {
  const slug = slugify('aaaa '.repeat(20), 'task');
  assert.ok(Array.from(slug).length <= 60);
  assert.equal(slug.endsWith('-'), false);
  assert.equal(slug, 'aaaa-aaaa-aaaa-aaaa-aaaa-aaaa-aaaa-aaaa-aaaa-aaaa-aaaa-aaaa');
});

test('ключи: форма CODE-N, разбор сегмента и регистронезависимость', () => {
  assert.equal(isValidKey('DES-1'), true);
  assert.equal(isValidKey('des-354'), true);
  assert.equal(isValidKey('DIZ2-12'), true);
  assert.equal(isValidKey('BRD-2'), true);
  assert.equal(isValidKey('DES-'), false);
  assert.equal(isValidKey('-3'), false);
  assert.equal(isValidKey('DESIGN-3'), false);
  assert.equal(isValidKey('D1-2'), false);
  assert.equal(isValidKey('DES-3.5'), false);

  assert.deepEqual(parseDeepLinkSegment('des-1-dizayn'), { key: 'DES-1', slug: 'dizayn' });
  assert.deepEqual(parseDeepLinkSegment('DES-354'), { key: 'DES-354', slug: '' });
  assert.deepEqual(parseDeepLinkSegment('des-1-per-vo-vseh-spek'), { key: 'DES-1', slug: 'per-vo-vseh-spek' });
  assert.equal(parseDeepLinkSegment('notifications'), null);
  assert.equal(parseDeepLinkSegment('des--dizayn'), null);
});

test('сегменты и пути строятся из ключа и заголовка', () => {
  assert.equal(deepLinkSegment('des-1', 'Дизайн', 'board'), 'DES-1-dizayn');
  assert.equal(deepLinkSegment('des-354', 'Перевод всех СПЕК', 'task'), 'DES-354-perevod-vsekh-spek');
  assert.equal(deepLinkSegment('des-354', '   ', 'task'), 'DES-354-task');

  assert.equal(boardPathOf({ key: 'DES-1', name: 'Дизайн' }), '/DES-1-dizayn');
  assert.equal(boardPathOf({ name: 'Дизайн' }), null);
  assert.equal(taskPathOf({ key: 'DES-1', name: 'Дизайн' }, { key: 'DES-354', title: 'Перевод СПЕК' }),
    '/DES-1-dizayn/DES-354-perevod-spek');
  assert.equal(taskPathOf({ key: 'DES-1', name: 'Дизайн' }, { title: 'Без ключа' }), null);
});

test('разбор пути: доска, задача, выборка, корень и мусор', () => {
  assert.deepEqual(parseDeepLinkPath('/'), { kind: 'root' });
  assert.deepEqual(parseDeepLinkPath('/DES-1-dizayn'), {
    kind: 'board', board: { key: 'DES-1', slug: 'dizayn' },
  });
  assert.deepEqual(parseDeepLinkPath('/DES-1-dizayn/DES-354-perevod'), {
    kind: 'task', board: { key: 'DES-1', slug: 'dizayn' }, selection: null,
    task: { key: 'DES-354', slug: 'perevod' },
  });
  assert.deepEqual(parseDeepLinkPath('/des-1'), { kind: 'board', board: { key: 'DES-1', slug: '' } });
  assert.deepEqual(parseDeepLinkPath('/a/b/c'), { kind: 'invalid' });
  assert.deepEqual(parseDeepLinkPath('/notifications'), { kind: 'invalid' });
  assert.deepEqual(parseDeepLinkPath('/a/b/c/d'), { kind: 'invalid' });
});

test('выборка в пути: идентификатор и слаг, старый адрес без идентификатора', () => {
  assert.deepEqual(parseDeepLinkPath('/DES-1-dizayn/472-sprint-planirovanie'), {
    kind: 'selection', board: { key: 'DES-1', slug: 'dizayn' },
    selection: { id: '472', slug: 'sprint-planirovanie', segment: '472-sprint-planirovanie' },
  });
  assert.deepEqual(parseDeepLinkPath('/DES-1-dizayn/472-sprint/DES-354-perevod'), {
    kind: 'task', board: { key: 'DES-1', slug: 'dizayn' },
    selection: { id: '472', slug: 'sprint', segment: '472-sprint' },
    task: { key: 'DES-354', slug: 'perevod' },
  });
  // Старый адрес без идентификатора (только слаг) продолжает разбираться.
  assert.deepEqual(parseDeepLinkPath('/DES-1-dizayn/sprint-planirovanie'), {
    kind: 'selection', board: { key: 'DES-1', slug: 'dizayn' },
    selection: { id: null, slug: 'sprint-planirovanie', segment: 'sprint-planirovanie' },
  });
  // Сегмент, похожий на ключ, — это задача, а не выборка.
  assert.deepEqual(parseDeepLinkPath('/DES-1-dizayn/DES-354-perevod').kind, 'task');
  assert.equal(parseSelectionSegment('DES-354-perevod'), null);
  assert.deepEqual(parseSelectionSegment('sprint-planirovanie'),
    { id: null, slug: 'sprint-planirovanie', segment: 'sprint-planirovanie' });
  assert.equal(parseSelectionSegment('--x--'), null);

  // Построение: идентификатор (3 цифры из id) стоит перед слагом имени;
  // одноимённые выборки получают разные сегменты.
  assert.match(selectionSegmentOf({ id: 's1', name: 'Спринт планирование' }), /^\d{3}-sprint-planirovanie$/u);
  assert.notEqual(selectionSegmentOf({ id: 's1', name: 'Дубль' }), selectionSegmentOf({ id: 's2', name: 'Дубль' }));
  assert.equal(selectionPathOf({ key: 'DES-1', name: 'Дизайн' }, { id: 's1', name: 'Спринт планирование' }),
    `/DES-1-dizayn/${selectionShortId('s1')}-sprint-planirovanie`);
  assert.equal(taskPathOf({ key: 'DES-1', name: 'Дизайн' }, { key: 'DES-354', title: 'Перевод' }, { id: 's1', name: 'Спринт' }),
    `/DES-1-dizayn/${selectionShortId('s1')}-sprint/DES-354-perevod`);
  assert.equal(taskPathOf({ key: 'DES-1', name: 'Дизайн' }, { key: 'DES-354', title: 'Перевод' }, null),
    '/DES-1-dizayn/DES-354-perevod');
});

test('каноничность адреса: старый слаг и регистр не каноничны', () => {
  assert.equal(canonicalPath('/DES-1-dizayn', '/DES-1-dizayn'), true);
  assert.equal(canonicalPath('/des-1-dizayn', '/DES-1-dizayn'), false);
  assert.equal(canonicalPath('/DES-1-staroe-imya', '/DES-1-dizayn'), false);
  assert.equal(canonicalPath('/DES-1-dizayn/', '/DES-1-dizayn'), true);
});

test('basename роутера нормализует BASE_URL сборки', () => {
  assert.equal(routerBasename(), '/');
  assert.equal(basenameFrom(undefined), '/');
  assert.equal(basenameFrom('/'), '/');
  assert.equal(basenameFrom('./'), '/');
  assert.equal(basenameFrom('/app/'), '/app');
  assert.equal(basenameFrom('/thedachnik/'), '/thedachnik');
  assert.equal(basenameFrom('/thedachnik/app/'), '/thedachnik/app');
});
