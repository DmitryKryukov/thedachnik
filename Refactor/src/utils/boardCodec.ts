import type { ITask } from '../types/task';
import type { ITrack } from '../types/track';
import { isPlainTask, isValidTask, parseTask } from './taskCodec';
import { isValidTrack, normalizeTrack } from './trackCodec';

export const BOARD_VERSION = 1;

export interface BoardData {
  version: number;
  tracks: ITrack[];
  tasks: ITask[];
}

export interface BoardIssue {
  code: 'json' | 'structure' | 'version' | 'track' | 'task' | 'duplicate-id' | 'track-reference';
  path: string;
  message: string;
}

export type BoardParseResult =
  | { ok: true; board: BoardData }
  | { ok: false; issues: BoardIssue[] };

export function decodeBoardDocument(value: unknown): BoardParseResult {
  if (!isPlainTask(value) || !Array.isArray(value.tracks) || !Array.isArray(value.tasks)) {
    return { ok: false, issues: [{ code: 'structure', path: '', message: 'Доска должна содержать массивы tracks и tasks' }] };
  }
  // Files written before the version field are the version 1 legacy format.
  if (value.version !== undefined && value.version !== BOARD_VERSION) {
    return { ok: false, issues: [{ code: 'version', path: 'version', message: 'Версия доски не поддерживается' }] };
  }

  const issues: BoardIssue[] = [];
  const tracks: ITrack[] = [];
  const tasks: ITask[] = [];
  const trackIds = new Set<string>();
  const taskIds = new Set<string>();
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
  return issues.length ? { ok: false, issues } : { ok: true, board: { version: BOARD_VERSION, tracks, tasks } };
}
