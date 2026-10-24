import { useRef } from 'react';
import type { ITask } from '../../../types/task';
import type { ITrack } from '../../../types/track';
import type { ITag } from '../../../types/tag';
import { taskCommands, cloneTask } from '../../../domain/board/taskCommands';
import { trackCommands, cloneTrack } from '../../../domain/board/trackCommands';
import { tagCommands, uniqueTagName } from '../../../domain/board/tagCommands';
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
  // Дубль тега — сущность с числителем и копии всех его задач: новые id,
  // те же треки, тег заменён на имя копии. Автоматика копии не срабатывает;
  // задачи — полные копии, поэтому «(копия)» в заголовках подчиняется
  // общей настройке дублирования, как у дубля трека.
  const duplicateTag = (source: ITag, targetIndex?: number) => {
    const current = board.read();
    const original = current.tags.find((tag) => tag.name === source.name && !tag.archived);
    if (!original) return;
    const copy: ITag = { ...structuredClone(original),
      name: uniqueTagName(current.tags.filter((tag) => !tag.archived), original.name) };
    const tasks = current.tasks.filter((task) =>
      !task.archived && (task.tags?.some((value) => value.toLowerCase() === original.name.toLowerCase()) ?? false))
      .map((task) => {
        const next = cloneTask(task, crypto.randomUUID(), suffix());
        const tags = (task.tags ?? []).map((value) =>
          value.toLowerCase() === original.name.toLowerCase() ? copy.name : value);
        if (tags.length) next.tags = tags;
        else delete next.tags;
        return next;
      });
    const index = targetIndex ?? current.tags.filter((tag) => !tag.archived)
      .findIndex((tag) => tag.name === original.name) + 1;
    if (board.execute(tagCommands.duplicate(copy, tasks, index), 'duplicateTag')) showToast(t('toast.tagDuplicated'));
  };
  // Дубль-ярлык: копия тега без копирования задач — каждая задача
  // оригинала получает дополнительный тег-копию и остаётся одной
  // сущностью. Автоматика копии не срабатывает; операция — одна
  // undo-точка. Жест универсальный: в будущем появится у всех разрезов,
  // поэтому отключается общим свитчем «Создать копию
  // разреза с ярлыками задач»; когда он выключен, Alt+Shift ведёт себя как Alt.
  const shortcutDuplicateTag = (source: ITag, targetIndex?: number) => {
    const current = board.read();
    const original = current.tags.find((tag) => tag.name === source.name && !tag.archived);
    if (!original) return;
    const copy: ITag = { ...structuredClone(original),
      name: uniqueTagName(current.tags.filter((tag) => !tag.archived), original.name) };
    const index = targetIndex ?? current.tags.filter((tag) => !tag.archived)
      .findIndex((tag) => tag.name === original.name) + 1;
    if (board.execute(tagCommands.shortcutDuplicate(copy, original.name, index), 'shortcutDuplicateTag')) {
      showToast(t('toast.tagShortcutsCreated'));
    }
  };
  const duplicateTask = (source: ITask) => {
    const original = liveTask(source);
    const copy = cloneTask(original, crypto.randomUUID(), suffix());
    if (board.execute(taskCommands.insertAfter(original.id, copy), 'duplicateTask')) showToast(t('toast.taskDuplicated'));
  };
  const taskDrag = useTaskDrag({
    onMoveTask: (id, trackId, position) => {
      const target = board.read().tracks.find((track) => track.id === trackId && !track.archived);
      const forced = target?.completeOnMove && preferences.hideCompleted ? 0 : position;
      board.execute(taskCommands.move(id, trackId, forced), 'moveTask');
    },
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
    onMove: (track, index) => { board.execute(trackCommands.move(track.id, index), 'moveTrack'); },
    onDuplicate: (track, index) => duplicateTrack(track, index, true),
    allowAltDuplicate: preferences.altDuplicateEnabled,
    columnSelector: '.tracks > [data-track-id]',
  });
  // Драг колонок тегов: цели — только колонки-сущности, «Без тегов» не
  // считается (её середина не участвует в расчёте индекса, бросок левее
  // первой колонки тегов невозможен).
  const tagDrag = useTrackDrag<ITag>({
    onMove: (tag, index) => { board.execute(tagCommands.move(tag.name, index), 'moveTag'); },
    onDuplicate: (tag, index) => duplicateTag(tag, index),
    onShortcutDuplicate: (tag, index) => shortcutDuplicateTag(tag, index),
    allowAltDuplicate: preferences.altDuplicateEnabled,
    allowShortcutDuplicate: preferences.shortcutDuplicateEnabled,
    columnSelector: '.tracks > [data-section-id]:not([data-section-id="empty:"])',
  });
  return { taskDrag, trackDrag, tagDrag, mergeGhostRef, mergeLabelRef, duplicateTask, duplicateTrack, duplicateTag, shortcutDuplicateTag };
}

export type BoardDragApi = ReturnType<typeof useBoardDrag>;

function columnDropGap<T>(
  items: T[],
  keyOf: (item: T) => string,
  state: { drag: { entity: T } | null; targetIndex: number | null; duplicateIndex: number | null; isCopy: boolean },
  item: T,
): string {
  if (!state.drag) return '';
  const key = keyOf(item);
  if (state.isCopy && state.duplicateIndex != null) {
    const index = items.findIndex((entry) => keyOf(entry) === key);
    if (state.duplicateIndex === index) return 'track--drop-gap';
    if (state.duplicateIndex === items.length && index === items.length - 1) return 'track--drop-gap-end';
    return '';
  }
  const sourceKey = keyOf(state.drag.entity);
  const sourceIndex = items.findIndex((entry) => keyOf(entry) === sourceKey);
  if (key === sourceKey || state.targetIndex === sourceIndex) return '';
  const others = items.filter((entry) => keyOf(entry) !== sourceKey);
  const index = others.findIndex((entry) => keyOf(entry) === key);
  if (index === state.targetIndex) return 'track--drop-gap';
  return state.targetIndex === others.length && index === others.length - 1 ? 'track--drop-gap-end' : '';
}

export function trackDropGap(activeTracks: ITrack[], state: BoardDragApi['trackDrag'], track: ITrack): string {
  return columnDropGap(activeTracks, (track) => track.id, state, track);
}

export function tagDropGap(activeTags: ITag[], state: BoardDragApi['tagDrag'], tag: ITag): string {
  return columnDropGap(activeTags, (tag) => tag.name, state, tag);
}
