import type { ITask } from '../types/task';
import type { ITrack } from '../types/track';
import type { ITag } from '../types/tag';
import { isPlainTask, isValidTask, parseTask } from './taskCodec';
import { isValidTrack, normalizeTrack } from './trackCodec';
import { isValidTag, normalizeTag } from './tagCodec';

export const BOARD_VERSION = 2;

export interface BoardData {
  version: number;
  tracks: ITrack[];
  tasks: ITask[];
  tags: ITag[];
}

export interface BoardIssue {
  code: 'json' | 'structure' | 'version' | 'track' | 'task' | 'tag' | 'duplicate-id' | 'track-reference';
  path: string;
  message: string;
}

export type BoardParseResult =
  | { ok: true; board: BoardData }
  | { ok: false; issues: BoardIssue[] };

// Сущности тегов появились в версии 2. Файл версии 1 (и хранилище до
// миграции) справочник тегов не содержит — он выводится из тегов задач:
// каноническое написание, алфавитный порядок, дефолтное оформление.
function deriveTags(tasks: ITask[]): ITag[] {
  const seen = new Set<string>();
  const tags: ITag[] = [];
  for (const task of tasks) {
    for (const name of task.tags ?? []) {
      const folded = name.toLowerCase();
      if (!seen.has(folded)) {
        seen.add(folded);
        tags.push({ name });
      }
    }
  }
  return tags.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
}

/**
 * Имена тегов уникальны без учёта регистра. Дубли во входных данных
 * (включая файлы версии 2) автонумеруются: «Имя 2», «Имя 3»… — политика
 * числителя единая для всех путей появления тегов.
 */
function dedupeTagNames(tags: ITag[]): ITag[] {
  const taken = new Set<string>();
  const result: ITag[] = [];
  for (const tag of tags) {
    if (!taken.has(tag.name.toLowerCase())) {
      taken.add(tag.name.toLowerCase());
      result.push(tag);
      continue;
    }
    const match = / (\d+)$/u.exec(tag.name);
    const stem = match ? tag.name.slice(0, -match[0].length) : tag.name;
    let number = Math.max(2, match ? Number(match[1]) : 1);
    while (taken.has(`${stem} ${number}`.toLowerCase())) number += 1;
    const name = `${stem} ${number}`;
    taken.add(name.toLowerCase());
    result.push({ ...tag, name });
  }
  return result;
}

export function decodeBoardDocument(value: unknown): BoardParseResult {
  if (!isPlainTask(value) || !Array.isArray(value.tracks) || !Array.isArray(value.tasks)) {
    return { ok: false, issues: [{ code: 'structure', path: '', message: 'Доска должна содержать массивы tracks и tasks' }] };
  }
  // Файлы до появления поля версии — формат версии 1 (без справочника тегов).
  if (value.version !== undefined && value.version !== BOARD_VERSION && value.version !== 1) {
    return { ok: false, issues: [{ code: 'version', path: 'version', message: 'Версия доски не поддерживается' }] };
  }
  const hasTagList = Array.isArray(value.tags);

  const issues: BoardIssue[] = [];
  const tracks: ITrack[] = [];
  const tags: ITag[] = [];
  const trackIds = new Set<string>();
  value.tracks.forEach((track: unknown, index: number) => {
    const path = `tracks[${index}]`;
    if (!isValidTrack(track)) {
      issues.push({ code: 'track', path, message: 'Некорректный трек' });
    } else if (trackIds.has(track.id)) {
      issues.push({ code: 'duplicate-id', path: `${path}.id`, message: 'Повторяющийся идентификатор трека' });
    } else {
      trackIds.add(track.id);
      tracks.push(normalizeTrack(track));
    }
  });
  if (hasTagList) {
    (value.tags as unknown[]).forEach((tag: unknown, index: number) => {
      const path = `tags[${index}]`;
      if (!isValidTag(tag)) {
        issues.push({ code: 'tag', path, message: 'Некорректный тег' });
      } else {
        tags.push(normalizeTag(tag));
      }
    });
  }

  const tasks: ITask[] = [];
  const taskIds = new Set<string>();
  value.tasks.forEach((task: unknown, index: number) => {
    const path = `tasks[${index}]`;
    if (!isValidTask(task) || !isPlainTask(task)) {
      issues.push({ code: 'task', path, message: 'Некорректная задача' });
      return;
    }
    if (taskIds.has(task.id as string)) {
      issues.push({ code: 'duplicate-id', path: `${path}.id`, message: 'Повторяющийся идентификатор задачи' });
      return;
    }
    taskIds.add(task.id as string);
    const parsedTask = parseTask(task);
    if (!trackIds.has(parsedTask.trackId)) {
      issues.push({ code: 'track-reference', path: `${path}.trackId`, message: 'Задача ссылается на неизвестный трек' });
      return;
    }
    tasks.push(parsedTask);
  });
  if (issues.length) return { ok: false, issues };

  // Теги задач вне справочника авто-создаются с дефолтным оформлением —
  // так же, как их создают правки задач и импорт (политика неизвестных
  // исполнителей).
  const known = new Set(tags.filter((tag) => !tag.archived).map((tag) => tag.name.toLowerCase()));
  for (const task of tasks) {
    for (const name of task.tags ?? []) {
      const folded = name.toLowerCase();
      if (!known.has(folded)) {
        known.add(folded);
        tags.push({ name });
      }
    }
  }
  return {
    ok: true,
    board: {
      version: BOARD_VERSION,
      tracks,
      tasks,
      tags: dedupeTagNames(hasTagList ? tags : deriveTags(tasks)),
    },
  };
}
