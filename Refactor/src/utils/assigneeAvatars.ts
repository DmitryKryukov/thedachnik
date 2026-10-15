import type { Assignee } from '../types/task';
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