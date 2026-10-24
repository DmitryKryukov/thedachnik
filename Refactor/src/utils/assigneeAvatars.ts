import type { CSSProperties } from 'react';
import type { Assignee } from '../types/task';
import { TrackColor } from '../types/track';
import asya from '../assets/asya.png';
import vlad from '../assets/vlad.png';
import olya from '../assets/olya.png';
import dima from '../assets/dima.png';

export const assigneeAvatars: Record<Assignee, string> = {
  Ася: asya,
  Влад: vlad,
  Оля: olya,
  Дима: dima,
};

export const assigneeColorClass: Record<Assignee, string> = {
  Ася: 'assignee--asya',
  Влад: 'assignee--vlad',
  Оля: 'assignee--olya',
  Дима: 'assignee--dima',
};

// Оттенок секции исполнителя в разрезе «по исполнителям» — значения
// палитры треков (те же токены --track-<color>): Ася розовый,
// Влад красный, Оля голубой, Дима зелёный.
export const assigneeSectionColor: Record<Assignee, TrackColor> = {
  Ася: 'pink',
  Влад: 'red',
  Оля: 'cyan',
  Дима: 'green',
};

function randomRotate(): number {
  return Math.random() * 10 - 5;
}

export const assigneeRotation: Record<Assignee, number> = {
  Ася: randomRotate(),
  Влад: -5,
  Оля: randomRotate(),
  Дима: randomRotate(),
};

export function assigneeRotate(assignee: string | null): CSSProperties | undefined {
  if (!assignee) return undefined;
  const value = assigneeRotation[assignee as Assignee];
  if (value === undefined) return undefined;
  return { ['--assignee-rotate']: `${value}deg` } as CSSProperties;
}