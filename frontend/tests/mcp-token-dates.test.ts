import assert from 'node:assert/strict';
import test from 'node:test';
import { formatTokenExpiry, formatTokenUsage } from '../src/utils/mcpTokenDates';

const today = new Date(2026, 11, 17, 0, 2);

test('MCP: год срока действия показывается только за пределами текущего года', () => {
  assert.equal(formatTokenExpiry('2026-12-17T23:59:00', 'ru', today), '17 дек');
  assert.equal(formatTokenExpiry('2027-12-16T10:00:00', 'ru', today), '16 дек 2027');
  assert.equal(formatTokenExpiry('2027-01-01T00:01:00', 'en', today), 'Jan 1, 2027');
  assert.equal(formatTokenExpiry('bad', 'en', today), '—');
});

test('MCP: активность считается по дням местного календаря и склоняется по языку', () => {
  assert.equal(formatTokenUsage('2026-12-17T00:01:00', 'ru', today), 'сегодня');
  assert.equal(formatTokenUsage('2026-12-16T23:59:00', 'ru', today), 'вчера');
  assert.equal(formatTokenUsage('2026-12-15T22:00:00', 'ru', today), '2 дня назад');
  assert.equal(formatTokenUsage('2026-11-26T22:00:00', 'ru', today), '21 день назад');
  assert.equal(formatTokenUsage('2026-12-10T21:00:00', 'en', today), '7 days ago');
  assert.equal(formatTokenUsage('bad', 'ru', today), '—');
});
