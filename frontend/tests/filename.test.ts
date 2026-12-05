import test from 'node:test';
import assert from 'node:assert/strict';
import { exportBoardFileName, sanitizeFilename } from '../src/utils/filename';

test('имя доски транслитерируется латиницей с сохранением регистра и дефисами', () => {
  assert.equal(exportBoardFileName('Задачи'), 'Zadachi');
  assert.equal(exportBoardFileName('Мои Задачи'), 'Moi-Zadachi');
  assert.equal(exportBoardFileName('Инициативы'), 'Initsiativy');
  assert.equal(exportBoardFileName('мой проект'), 'moy-proekt');
});

test('многосимвольный транслит: ж/х/ц/ч/ш/щ/ю/я, ъ и ь', () => {
  assert.equal(exportBoardFileName('Объединение'), 'Obedinenie');
  assert.equal(exportBoardFileName('Ёлка'), 'Yolka');
  assert.equal(exportBoardFileName('ещё раз'), 'eshchyo-raz');
  assert.equal(exportBoardFileName('подъезд'), 'podezd');
  assert.equal(exportBoardFileName('Журнал'), 'Zhurnal');
  assert.equal(exportBoardFileName('большой'), 'bolshoy');
});

test('разделители превращаются в дефисы и схлопываются', () => {
  assert.equal(exportBoardFileName('Дом  —  работа'), 'Dom-rabota');
  assert.equal(exportBoardFileName('a   b'), 'a-b');
  assert.equal(exportBoardFileName('--край--'), 'kray');
  assert.equal(exportBoardFileName('имя/с:недопустимыми*символами?'), 'imyasnedopustimymisimvolami');
});

test('латинские имена остаются как есть, пустое — фолбэк Thedachnik', () => {
  assert.equal(exportBoardFileName('My Board 2025'), 'My-Board-2025');
  assert.equal(exportBoardFileName('###'), 'Thedachnik');
  assert.equal(exportBoardFileName(''), 'Thedachnik');
  assert.equal(exportBoardFileName('🙂'), 'Thedachnik');
});

test('имя обрезается до 100 символов без висячего дефиса', () => {
  const long = 'Задача '.repeat(40);
  const name = exportBoardFileName(long);
  assert.ok(name.length <= 100);
  assert.equal(name.endsWith('-'), false);
});

test('sanitizeFilename для фрагментов не меняет своё поведение', () => {
  assert.equal(sanitizeFilename('Задача: разбор'), 'Задача разбор');
  assert.equal(sanitizeFilename('   '), 'Thedachnik');
});
