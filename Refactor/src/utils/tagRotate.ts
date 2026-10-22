import type { CSSProperties } from 'react';

// Стабильный псевдослучайный поворот тэга ±5°: угол выводится из хэша текста,
// поэтому не прыгает при перерендерах и undo (по образцу assigneeRotate).
export function tagRotate(tag: string): CSSProperties | undefined {
  if (!tag) return undefined;
  let hash = 0;
  for (let index = 0; index < tag.length; index += 1) {
    hash = (hash * 31 + tag.charCodeAt(index)) | 0;
  }
  const value = Math.abs(hash % 11) - 5;
  return { ['--tag-rotate']: `${value}deg` } as CSSProperties;
}
