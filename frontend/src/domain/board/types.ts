import type { ITask } from '../../types/task';
import type { ITrack } from '../../types/track';
import type { ITag } from '../../types/tag';
import type { IType } from '../../types/type';
import type { IAssignee } from '../../types/assignee';
import type { TrackColor, TrackIcon } from '../../types/track';

/** Выборка (скоуп-спринт) доски: мета и упорядоченное членство задач. */
export interface SelectionData {
  id: string;
  name: string;
  color?: TrackColor;
  icon?: TrackIcon;
  taskIds: string[];
}

export interface BoardState {
  tasks: ITask[];
  tracks: ITrack[];
  tags: ITag[];
  types: IType[];
  assignees: IAssignee[];
  /** Выборки доски: входят в историю — операции скоупа откатываются. */
  selections: SelectionData[];
}

export type BoardUpdate = (board: BoardState) => BoardState;

export type BoardOperation =
  | 'moveTask' | 'completeOnMove' | 'moveTrack' | 'duplicateTask'
  | 'mergeTasks' | 'duplicateTrack' | 'importBoard' | 'importTask' | 'importColumn' | 'createTask'
  | 'updateTask' | 'cutValue' | 'createTrack' | 'archiveTask'
  | 'toggleStatus' | 'cutTask' | 'pasteTask' | 'cutTasks' | 'pasteTasks'
  | 'renameTrack' | 'excludeTrackFromCuts' | 'sortTasks'
  | 'archiveTrack' | 'archiveTasks' | 'archiveAll' | 'deleteArchive'
  | 'deleteTrack' | 'deleteTag' | 'deleteType' | 'deleteAssignee'
  | 'createTag' | 'updateTag' | 'moveTag' | 'duplicateTag' | 'stripTag'
  | 'shortcutDuplicateTag'
  | 'archiveTag' | 'archiveTagTasks' | 'cutTagTasks' | 'pasteTagTasks'
  | 'createType' | 'updateType' | 'moveType' | 'duplicateType' | 'stripType'
  | 'archiveType' | 'archiveTypeTasks' | 'cutTypeTasks' | 'pasteTypeTasks'
  | 'createAssignee' | 'updateAssignee' | 'moveAssignee' | 'duplicateAssignee'
  | 'stripAssignee' | 'shortcutDuplicateAssignee'
  | 'archiveAssignee' | 'archiveAssigneeTasks' | 'cutAssigneeTasks' | 'pasteAssigneeTasks'
  | 'cutNoneTasks' | 'pasteNoneTasks' | 'archiveNoneTasks' | 'moveColumnTasks'
  | 'moveToScope' | 'moveFromScope' | 'sortScope' | 'assignTask'
  | 'createSelection' | 'updateSelection' | 'removeSelection';

// An anchor belongs to the visible instance, but identifies a real entity in
// the full board. Hidden cards never change the meaning of before/after.
export interface TaskDropPosition {
  anchorTaskId: string;
  side: 'before' | 'after';
}

export type TaskPosition = number | TaskDropPosition | undefined;

export function insertionIndex<T extends { id: string }>(items: T[], position?: TaskPosition): number {
  if (typeof position === 'object') {
    const index = items.findIndex((item) => item.id === position.anchorTaskId);
    return index < 0 ? items.length : index + (position.side === 'after' ? 1 : 0);
  }
  return Math.max(0, Math.min(position ?? items.length, items.length));
}