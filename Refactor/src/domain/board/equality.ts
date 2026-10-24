import { DEFAULT_TASK_PRIORITY, DEFAULT_TASK_TYPE, type ITask } from '../../types/task';
import type { ITrack } from '../../types/track';
import type { ITag } from '../../types/tag';
import type { BoardState } from './types';

// Persisted entity data consists of primitives, records, arrays and Dates.
// Compare the full object so a future field cannot become an invisible edit.
function sameData(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a instanceof Date || b instanceof Date) {
    return a instanceof Date && b instanceof Date && a.getTime() === b.getTime();
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length &&
      a.every((value, index) => sameData(value, b[index]));
  }
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left).filter((key) => left[key] !== undefined);
  return keys.length === Object.keys(right).filter((key) => right[key] !== undefined).length &&
    keys.every((key) => sameData(left[key], right[key]));
}

export function sameTask(a: ITask, b: ITask): boolean {
  const normalized = (task: ITask) => ({ ...task,
    title: task.title.trim(), description: task.description.trim(),
    type: task.type ?? DEFAULT_TASK_TYPE, priority: task.priority ?? DEFAULT_TASK_PRIORITY,
    assignees: task.assignees ?? [], tags: task.tags ?? [], archived: !!task.archived });
  return a === b || sameData(normalized(a), normalized(b));
}

function sameTrack(a: ITrack, b: ITrack): boolean {
  const normalized = (track: ITrack) => ({ ...track, archived: !!track.archived,
    excludedFromCuts: !!track.excludedFromCuts, completeOnMove: !!track.completeOnMove });
  return a === b || sameData(normalized(a), normalized(b));
}

function sameTag(a: ITag, b: ITag): boolean {
  const normalized = (tag: ITag) => ({ ...tag, completeOnAdd: !!tag.completeOnAdd, archived: !!tag.archived });
  return a === b || sameData(normalized(a), normalized(b));
}

export function sameBoard(a: BoardState, b: BoardState): boolean {
  return a === b || (a.tasks.length === b.tasks.length && a.tracks.length === b.tracks.length &&
    a.tags.length === b.tags.length &&
    a.tasks.every((task, index) => sameTask(task, b.tasks[index])) &&
    a.tracks.every((track, index) => sameTrack(track, b.tracks[index])) &&
    a.tags.every((tag, index) => sameTag(tag, b.tags[index])));
}

export function isSameTaskOrder(a: ITask[], b: ITask[]): boolean {
  return a.length === b.length && a.every((task, index) =>
    task.id === b[index].id && task.trackId === b[index].trackId);
}
