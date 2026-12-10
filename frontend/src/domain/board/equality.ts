import { DEFAULT_TASK_PRIORITY, type ITask } from '../../types/task';
import type { ITrack } from '../../types/track';
import type { ITag } from '../../types/tag';
import type { IType } from '../../types/type';
import type { IAssignee } from '../../types/assignee';
import type { BoardState, SelectionData } from './types';

// Persisted entity data consists of primitives, records, arrays and Dates.
// Compare the full object so a future field cannot become an invisible edit.
export function sameData(a: unknown, b: unknown): boolean {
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
    type: task.type, priority: task.priority ?? DEFAULT_TASK_PRIORITY,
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

function sameType(a: IType, b: IType): boolean {
  const normalized = (type: IType) => ({ ...type, completeOnAdd: !!type.completeOnAdd, archived: !!type.archived });
  return a === b || sameData(normalized(a), normalized(b));
}

function sameAssignee(a: IAssignee, b: IAssignee): boolean {
  const normalized = (assignee: IAssignee) => ({ ...assignee, archived: !!assignee.archived });
  return a === b || sameData(normalized(a), normalized(b));
}

function sameSelection(a: SelectionData, b: SelectionData): boolean {
  return a.id === b.id && a.name === b.name && a.icon === b.icon && a.color === b.color &&
    a.taskIds.length === b.taskIds.length && a.taskIds.every((taskId, index) => taskId === b.taskIds[index]);
}

export function sameBoard(a: BoardState, b: BoardState): boolean {
  // Дефолтные прочтения справочников: доскам без справочников из старых
  // путей соответствуют пустые.
  const aTags = a.tags ?? [], bTags = b.tags ?? [];
  const aTypes = a.types ?? [], bTypes = b.types ?? [];
  const aAssignees = a.assignees ?? [], bAssignees = b.assignees ?? [];
  const aSelections = a.selections ?? [], bSelections = b.selections ?? [];
  return a === b || (a.tasks.length === b.tasks.length && a.tracks.length === b.tracks.length &&
    aTags.length === bTags.length && aTypes.length === bTypes.length &&
    aAssignees.length === bAssignees.length && aSelections.length === bSelections.length &&
    a.tasks.every((task, index) => sameTask(task, b.tasks[index])) &&
    a.tracks.every((track, index) => sameTrack(track, b.tracks[index])) &&
    aTags.every((tag, index) => sameTag(tag, bTags[index])) &&
    aTypes.every((type, index) => sameType(type, bTypes[index])) &&
    aAssignees.every((assignee, index) => sameAssignee(assignee, bAssignees[index])) &&
    aSelections.every((selection, index) => sameSelection(selection, bSelections[index])));
}

export function isSameTaskOrder(a: ITask[], b: ITask[]): boolean {
  return a.length === b.length && a.every((task, index) =>
    task.id === b[index].id && task.trackId === b[index].trackId);
}
