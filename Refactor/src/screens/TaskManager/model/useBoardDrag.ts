import { useRef } from 'react';
import type { ITask } from '../../../types/task';
import type { ITrack } from '../../../types/track';
import { taskCommands, cloneTask } from '../../../domain/board/taskCommands';
import { trackCommands, cloneTrack } from '../../../domain/board/trackCommands';
import { useTaskDrag } from '../../../hooks/useTaskDrag';
import { useTrackDrag } from '../../../hooks/useTrackDrag';
import { useTranslation } from '../../../i18n/LangContext';
import { useToast } from '../../../components/Toast/ToastContext';
import type { BoardApi } from './useBoard';
import type { BoardView } from './useBoardView';
import type { BoardPreferences } from './useBoardPreferences';

export function useBoardDrag(board: BoardApi, view: BoardView, preferences: BoardPreferences, onDragStart: () => void) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const mergeGhostRef = useRef<HTMLDivElement>(null);
  const mergeLabelRef = useRef<HTMLDivElement>(null);
  const suffix = () => preferences.markCopyOnDuplicate ? t('toast.copySuffix') : '';
  const liveTask = (task: ITask) => board.read().tasks.find((item) => item.id === task.id) ?? task;
  const section = (key: string) => view.cutSections.find((item) => item.key === key) ?? { key, title: key };
  const duplicateTrack = (source: ITrack, targetIndex?: number, activeIndex = false) => {
    const current = board.read();
    const original = current.tracks.find((track) => track.id === source.id);
    if (!original) return;
    const copy = cloneTrack(original, crypto.randomUUID(), suffix());
    const tasks = current.tasks.filter((task) => task.trackId === source.id && !task.archived)
      .map((task) => ({ ...cloneTask(task, crypto.randomUUID(), suffix()), trackId: copy.id }));
    const index = targetIndex ?? current.tracks.findIndex((track) => track.id === source.id) + 1;
    if (board.execute(trackCommands.duplicate(copy, tasks, index, activeIndex), 'duplicateTrack')) showToast(t('toast.trackDuplicated'));
  };
  const duplicateTask = (source: ITask) => {
    const original = liveTask(source);
    const copy = cloneTask(original, crypto.randomUUID(), suffix());
    if (board.execute(taskCommands.insertAfter(original.id, copy), 'duplicateTask')) showToast(t('toast.taskDuplicated'));
  };
  const taskDrag = useTaskDrag({
    onMoveTask: (id, trackId, position) => { board.execute(taskCommands.move(id, trackId, position), 'moveTask'); },
    onDuplicateTask: (task, trackId, position) => {
      const copy = cloneTask(liveTask(task), crypto.randomUUID(), suffix());
      if (board.execute(taskCommands.insert(copy, trackId, position), 'duplicateTask')) showToast(t('toast.taskDuplicated'));
    },
    onCutMove: (task, source, target, position) => {
      board.execute(taskCommands.cutMove(task.id, view.cut, source === null ? null : section(source), section(target), position), 'cutValue');
    },
    onCutDuplicate: (task, source, target, position) => {
      const copy = cloneTask(liveTask(task), crypto.randomUUID(), suffix());
      if (board.execute(taskCommands.cutDuplicate(copy, view.cut, source === null ? null : section(source), section(target), position), 'duplicateTask')) showToast(t('toast.taskDuplicated'));
    },
    onCutAddValue: (task, target) => { board.execute(taskCommands.cutAdd(task.id, view.cut, section(target)), 'cutValue'); },
    onMergeTasks: (task, targetId) => {
      if (board.execute(taskCommands.merge(task.id, targetId), 'mergeTasks')) showToast(t('toast.tasksMerged'));
    },
    onDragStart, allowAltDuplicate: preferences.altDuplicateEnabled,
    allowCmdAdd: preferences.cmdAddEnabled && (view.cut === 'assignee' || view.cut === 'tag'),
    allowShiftMerge: preferences.shiftMergeEnabled, mergeGhostRef, mergeLabelRef,
  });
  const trackDrag = useTrackDrag({
    onMoveTrack: (id, index) => { board.execute(trackCommands.move(id, index), 'moveTrack'); },
    onDuplicateTrack: (track, index) => duplicateTrack(track, index, true),
    allowAltDuplicate: preferences.altDuplicateEnabled,
  });
  return { taskDrag, trackDrag, mergeGhostRef, mergeLabelRef, duplicateTask, duplicateTrack };
}

export type BoardDragApi = ReturnType<typeof useBoardDrag>;

export function trackDropGap(activeTracks: ITrack[], state: BoardDragApi['trackDrag'], track: ITrack): string {
  if (!state.drag) return '';
  if (state.isCopy && state.duplicateIndex != null) {
    const index = activeTracks.findIndex((item) => item.id === track.id);
    if (state.duplicateIndex === index) return 'track--drop-gap';
    if (state.duplicateIndex === activeTracks.length && index === activeTracks.length - 1) return 'track--drop-gap-end';
    return '';
  }
  const sourceIndex = activeTracks.findIndex((item) => item.id === state.drag!.track.id);
  if (track.id === state.drag.track.id || state.targetIndex === sourceIndex) return '';
  const others = activeTracks.filter((item) => item.id !== state.drag!.track.id);
  const index = others.findIndex((item) => item.id === track.id);
  if (index === state.targetIndex) return 'track--drop-gap';
  return state.targetIndex === others.length && index === others.length - 1 ? 'track--drop-gap-end' : '';
}
