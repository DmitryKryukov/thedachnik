import type { CSSProperties } from 'react';
import type { TrackColor } from '../types/track';

/**
 * Тинты доски/выборки (эталон ноябрьской сборки — color-mix поверх палитры
 * --track-*): подложка триггера и цвет строки меню.
 */

/** Триггер меню досок: подложка и подсветка наведения. */
export function boardTriggerVars(color?: TrackColor): CSSProperties {
  if (!color) return {};
  return {
    '--board-tint-bg': `color-mix(in srgb, var(--track-${color}) var(--surface-tint, 10%), var(--background-base))`,
    '--board-tint-hover': `color-mix(in srgb, var(--track-${color}) var(--surface-tint-hover, 18%), var(--background-card))`,
  } as CSSProperties;
}

/** Строка меню: тинт текста и индикаторов цветом сущности. */
export function boardRowVars(color?: TrackColor): CSSProperties {
  if (!color) return {};
  return { '--track-color': `var(--track-${color})` } as CSSProperties;
}
