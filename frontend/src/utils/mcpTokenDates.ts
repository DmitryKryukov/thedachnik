import type { Lang } from '../i18n/types';

function localDay(date: Date) {
  // Сравниваем календарные даты пользователя, включая дни перевода часов.
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
}

export function formatTokenExpiry(value: string, lang: Lang, today: Date): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  const year = date.getFullYear() !== today.getFullYear();
  const short = date.toLocaleDateString(lang, { day: 'numeric', month: 'short' }).replace(/\.$/, '');
  if (!year) return short;
  return short + (lang === 'ru' ? ' ' : ', ') + date.getFullYear();
}

export function formatTokenUsage(value: string, lang: Lang, today: Date): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  const days = Math.min(0, localDay(date) - localDay(today));
  // В макете «2 дня назад», а не «позавчера».
  return new Intl.RelativeTimeFormat(lang, { numeric: days < -1 ? 'always' : 'auto' }).format(days, 'day');
}
