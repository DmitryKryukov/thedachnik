import { useRef } from 'react';
import type { ITask } from '../../../types/task';
import type { ITrack } from '../../../types/track';
import type { ITag } from '../../../types/tag';
import type { IType } from '../../../types/type';
import type { IAssignee } from '../../../types/assignee';
import { taskCommands, cloneTask } from '../../../domain/board/taskCommands';
import { trackCommands, cloneTrack } from '../../../domain/board/trackCommands';
import { tagCommands, uniqueTagName } from '../../../domain/board/tagCommands';
import { typeCommands, uniqueTypeName } from '../../../domain/board/typeCommands';
import { assigneeCommands } from '../../../domain/board/assigneeCommands';
import { isSeparatorName } from '../../../utils/separatorName';
import { assigneeAvatarCopySource } from '../../../utils/assigneeAvatars';
import { useTaskDrag } from '../../../hooks/useTaskDrag';
import { useTrackDrag } from '../../../hooks/useTrackDrag';
import { useTranslation } from '../../../i18n/LangContext';
import { useToast } from '../../../components/Toast/ToastContext';
import type { BoardApi } from './useBoard';
import type { BoardView } from './useBoardView';
import type { BoardPreferences } from './useBoardPreferences';
import type { BoardUpdate, TaskPosition } from '../../../domain/board/types';
import type { ScopeInsert } from '../../../domain/board/selectionCommands';
import { SELECTION_BACKLOG_KEY, SELECTION_SCOPE_KEY } from '../../../domain/cuts/keys';

/** Обработчики дропа задач в зоны скоупа («пузырь», панель, оверлей). */
export interface ScopeDropHandlers {
  /** Перенос между бэклогом и скоупом или внутри скоупа. */
  onMove: (task: ITask, source: string | null, target: string, position?: TaskPosition) => void;
  /** Бросок на «пузырь» (счётчик скоупа дрожит). */
  onBubbleDrop: (task: ITask) => void;
}

const isScopeSection = (key: string | null | undefined): boolean =>
  key === SELECTION_SCOPE_KEY || key === SELECTION_BACKLOG_KEY;

export function useBoardDrag(board: BoardApi, view: BoardView, preferences: BoardPreferences, onDragStart: () => void,
  scope?: ScopeDropHandlers, scopeInsert?: ScopeInsert) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  // Копии задач в режиме «Задачи» выборки сразу входят в её скоуп.
  const insert = (update: BoardUpdate, ids: string[]): BoardUpdate =>
    (scopeInsert ? scopeInsert(update, ids) : update);
  const mergeGhostRef = useRef<HTMLDivElement>(null);
  const mergeLabelRef = useRef<HTMLDivElement>(null);
  const suffix = () => preferences.markCopyOnDuplicate ? t('toast.copySuffix') : '';
  // Суффикс « (копия)» портит дефис-имя: паттерн перестаёт быть дефисом,
  // поэтому имя любой сущности, совпадающей с паттерном, копируется как
  // есть. Суффикс на заголовках задач — по общей настройке.
  const nameSuffix = (name: string) => isSeparatorName(name) ? '' : suffix();
  const liveTask = (task: ITask) => board.read().tasks.find((item) => item.id === task.id) ?? task;
  const section = (key: string) => view.cutSections.find((item) => item.key === key) ?? { key, title: key };
  const duplicateTrack = (source: ITrack, targetIndex?: number, activeIndex = false) => {
    const current = board.read();
    const original = current.tracks.find((track) => track.id === source.id);
    if (!original) return;
    // Копия сепаратора — сепаратор: флаг и ноль задач переносятся клоном.
    const copy = cloneTrack(original, crypto.randomUUID(), nameSuffix(original.name));
    const tasks = current.tasks.filter((task) => task.trackId === source.id && !task.archived)
      .map((task) => ({ ...cloneTask(task, crypto.randomUUID(), suffix()), trackId: copy.id }));
    const index = targetIndex ?? current.tracks.findIndex((track) => track.id === source.id) + 1;
    if (board.execute(trackCommands.duplicate(copy, tasks, index, activeIndex), 'duplicateTrack')) {
      if (copy.separator) showToast(t('toast.separatorDuplicated'), { kind: 'duplicated' });
      else showToast(t('toast.trackDuplicated', { name: original.name }), { kind: 'duplicated' });
    }
  };
  // Дубль тега — сущность с числителем и копии всех его задач: новые id,
  // те же треки, тег заменён на имя копии. Автоматика копии не срабатывает;
  // задачи — полные копии, поэтому «(копия)» в заголовках подчиняется
  // общей настройке дублирования, как у дубля трека. Копия сепаратора —
  // сепаратор: оригинальные сравниваются по id, имя копируется без
  // числителя (линии выведены из уникальности), задач у линий нет.
  const duplicateTag = (source: ITag, targetIndex?: number) => {
    const current = board.read();
    const original = current.tags.find((tag) => (source.id ? tag.id === source.id : tag.name === source.name) && !tag.archived);
    if (!original) return;
    const copy: ITag = { ...structuredClone(original),
      name: uniqueTagName(current.tags.filter((tag) => !tag.archived), original.name) };
    // Сепараторные копии получают свежий id — идентичность линий.
    if (copy.id) copy.id = crypto.randomUUID();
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
      .findIndex((tag) => (original.id ? tag.id === original.id : tag.name === original.name)) + 1;
    if (board.execute(tagCommands.duplicate(copy, tasks, index), 'duplicateTag')) {
      if (copy.separator) showToast(t('toast.separatorDuplicated'), { kind: 'duplicated' });
      else showToast(t('toast.tagDuplicated', { name: original.name }), { kind: 'duplicated' });
    }
  };
  // Дубль-ярлык: копия тега без копирования задач — каждая задача
  // оригинала получает дополнительный тег-копию и остаётся одной
  // сущностью. Автоматика копии не срабатывает; операция — одна
  // undo-точка. Жест универсальный: в будущем появится у всех разрезов,
  // поэтому отключается общим свитчем «Создать копию
  // разреза с ярлыками задач»; когда он выключен, Alt+Shift ведёт себя как Alt.
  // У сепараторов ярлыков нет (задач не держат): жест падает в обычный
  // альт-дубль линии.
  const shortcutDuplicateTag = (source: ITag, targetIndex?: number) => {
    if (source.separator) return duplicateTag(source, targetIndex);
    const current = board.read();
    const original = current.tags.find((tag) => tag.name === source.name && !tag.archived);
    if (!original) return;
    const copy: ITag = { ...structuredClone(original),
      name: uniqueTagName(current.tags.filter((tag) => !tag.archived), original.name) };
    const index = targetIndex ?? current.tags.filter((tag) => !tag.archived)
      .findIndex((tag) => tag.name === original.name) + 1;
    if (board.execute(tagCommands.shortcutDuplicate(copy, original.name, index), 'shortcutDuplicateTag')) {
      showToast(t('toast.tagShortcutsCreated'), { kind: 'shortcut' });
    }
  };
  // Дубль типа — сущность с числителем и копии всех его задач: новые id,
  // те же треки, тип заменён на имя копии. Автоматика копии не срабатывает;
  // задачи — полные копии, «(копия)» в заголовках — по общей настройке.
  // Ярлыков (Alt+Shift) у типов нет: тип однозначен, дополнительного
  // значения на задаче не существует — жест падает в обычный альт-дубль.
  // Копия сепаратора — сепаратор: id свежий, имя без числителя, задач нет.
  const duplicateType = (source: IType, targetIndex?: number) => {
    const current = board.read();
    const original = current.types.find((type) => (source.id ? type.id === source.id : type.name === source.name) && !type.archived);
    if (!original) return;
    const copy: IType = { ...structuredClone(original),
      name: uniqueTypeName(current.types.filter((type) => !type.archived), original.name) };
    if (copy.id) copy.id = crypto.randomUUID();
    const tasks = current.tasks.filter((task) =>
      !task.archived && task.type?.toLowerCase() === original.name.toLowerCase())
      .map((task) => {
        const next = cloneTask(task, crypto.randomUUID(), suffix());
        next.type = copy.name;
        return next;
      });
    const index = targetIndex ?? current.types.filter((type) => !type.archived)
      .findIndex((type) => (original.id ? type.id === original.id : type.name === original.name)) + 1;
    if (board.execute(typeCommands.duplicate(copy, tasks, index), 'duplicateType')) {
      if (copy.separator) showToast(t('toast.separatorDuplicated'), { kind: 'duplicated' });
      else showToast(t('toast.typeDuplicated', { name: original.name }), { kind: 'duplicated' });
    }
  };
  // Дубль исполнителя — сущность-копия (новый id, то же имя: имена могут
  // повторяться) и копии всех его задач: новые id, те же треки, значение
  // заменено на id копии. Автоматики у исполнителей нет; задачи — полные
  // копии, «(копия)» в заголовках — по общей настройке.
  const duplicateAssignee = (source: IAssignee, targetIndex?: number) => {
    const current = board.read();
    const original = (current.assignees ?? []).find((item) => item.id === source.id && !item.archived);
    if (!original) return;
    const copy: IAssignee = { ...structuredClone(original), id: crypto.randomUUID(), avatar: assigneeAvatarCopySource(original) };
    const tasks = current.tasks.filter((task) =>
      !task.archived && (task.assignees?.includes(original.id) ?? false))
      .map((task) => {
        const next = cloneTask(task, crypto.randomUUID(), suffix());
        const list = (task.assignees ?? []).map((id) => id === original.id ? copy.id : id);
        if (list.length) next.assignees = list;
        else delete next.assignees;
        return next;
      });
    const index = targetIndex ?? (current.assignees ?? []).filter((item) => !item.archived)
      .findIndex((item) => item.id === original.id) + 1;
    if (board.execute(assigneeCommands.duplicate(copy, tasks, index), 'duplicateAssignee')) {
      if (copy.separator) showToast(t('toast.separatorDuplicated'), { kind: 'duplicated' });
      else showToast(t('toast.assigneeDuplicated'), { kind: 'duplicated' });
    }
  };
  // Дубль-ярлык исполнителя: копия сущности без копирования задач —
  // каждая задача оригинала получает дополнительного исполнителя-копию
  // и остаётся одной сущностью. Жест универсальный (свитч «Создать
  // копию разреза с ярлыками задач»); когда он выключен, Alt+Shift
  // ведёт себя как обычный альт-дубль. У сепараторов ярлыков нет
  // (задачи не держат): жест падает в обычный альт-дубль линии.
  const shortcutDuplicateAssignee = (source: IAssignee, targetIndex?: number) => {
    if (source.separator) return duplicateAssignee(source, targetIndex);
    const current = board.read();
    const original = (current.assignees ?? []).find((item) => item.id === source.id && !item.archived);
    if (!original) return;
    const copy: IAssignee = { ...structuredClone(original), id: crypto.randomUUID(), avatar: assigneeAvatarCopySource(original) };
    const index = targetIndex ?? (current.assignees ?? []).filter((item) => !item.archived)
      .findIndex((item) => item.id === original.id) + 1;
    if (board.execute(assigneeCommands.shortcutDuplicate(copy, original.id, index), 'shortcutDuplicateAssignee')) {
      showToast(t('toast.assigneeShortcutsCreated'), { kind: 'shortcut' });
    }
  };
  const duplicateTask = (source: ITask) => {
    const original = liveTask(source);
    const copy = cloneTask(original, crypto.randomUUID(), suffix());
    if (board.execute(insert(taskCommands.insertAfter(original.id, copy), [copy.id]), 'duplicateTask')) showToast(t('toast.taskDuplicated', { name: original.title }), { kind: 'duplicated' });
  };
  const taskDrag = useTaskDrag({
    onMoveTask: (id, trackId, position) => {
      const target = board.read().tracks.find((track) => track.id === trackId && !track.archived);
      const forced = target?.completeOnMove && preferences.hideCompleted ? 0 : position;
      board.execute(taskCommands.move(id, trackId, forced), 'moveTask');
    },
    onDuplicateTask: (task, trackId, position) => {
      const original = liveTask(task);
      const copy = cloneTask(original, crypto.randomUUID(), suffix());
      if (board.execute(insert(taskCommands.insert(copy, trackId, position), [copy.id]), 'duplicateTask')) showToast(t('toast.taskDuplicated', { name: original.title }), { kind: 'duplicated' });
    },
    onCutMove: (task, source, target, position) => {
      // Скоуп — своя маршрутизация (добавить/убрать/пересортировать):
      // поля разреза броски в его зоны не трогают.
      if (isScopeSection(target) || isScopeSection(source)) {
        scope?.onMove(task, source, target, position);
        return;
      }
      board.execute(taskCommands.cutMove(task.id, view.cut, source === null ? null : section(source), section(target), position), 'cutValue');
    },
    onCutDuplicate: (task, source, target, position) => {
      if (isScopeSection(target)) return;
      const original = liveTask(task);
      const copy = cloneTask(original, crypto.randomUUID(), suffix());
      if (board.execute(insert(taskCommands.cutDuplicate(copy, view.cut, source === null ? null : section(source), section(target), position), [copy.id]), 'duplicateTask')) showToast(t('toast.taskDuplicated', { name: original.title }), { kind: 'duplicated' });
    },
    onCutAddValue: (task, target) => {
      if (isScopeSection(target)) return;
      board.execute(taskCommands.cutAdd(task.id, view.cut, section(target)), 'cutValue');
    },
    onMergeTasks: (task, targetId) => {
      const targetName = board.read().tasks.find((item) => item.id === targetId)?.title;
      if (board.execute(taskCommands.merge(task.id, targetId), 'mergeTasks')) {
        showToast(t('toast.tasksMerged', { name: task.title, other: targetName ?? '' }), { kind: 'merged' });
      }
    },
    onDragStart, allowAltDuplicate: preferences.altDuplicateEnabled,
    allowCmdAdd: preferences.cmdAddEnabled && (view.cut === 'assignee' || view.cut === 'tag'),
    allowShiftMerge: preferences.shiftMergeEnabled, mergeGhostRef, mergeLabelRef,
    onDropOnScopeBubble: scope?.onBubbleDrop,
  });
  const trackDrag = useTrackDrag({
    onMove: (track, index) => { board.execute(trackCommands.move(track.id, index), 'moveTrack'); },
    onDuplicate: (track, index) => duplicateTrack(track, index, true),
    allowAltDuplicate: preferences.altDuplicateEnabled,
    // Сепараторы-линии — такие же цели раскладки, как треки: их середины
    // считаются в общем порядке сущностей.
    columnSelector: '.tracks > [data-track-id], .tracks > [data-separator-id]',
  });
  // Драг колонок тегов: цели — только колонки-сущности, «Без тегов» не
  // считается (её середина не участвует в расчёте индекса, бросок левее
  // первой колонки тегов невозможен). Сепараторы-линии — тоже цели.
  const tagDrag = useTrackDrag<ITag>({
    onMove: (tag, index) => { board.execute(tagCommands.move(tag.name, index, tag.id), 'moveTag'); },
    onDuplicate: (tag, index) => duplicateTag(tag, index),
    onShortcutDuplicate: (tag, index) => shortcutDuplicateTag(tag, index),
    allowAltDuplicate: preferences.altDuplicateEnabled,
    allowShortcutDuplicate: preferences.shortcutDuplicateEnabled,
    columnSelector: '.tracks > [data-section-id]:not([data-section-id="empty:"]), .tracks > [data-separator-id]',
  });
  // Драг колонок типов: те же цели-сущности, «Без типа» не считается.
  // Ярлыка нет (тип однозначен): Alt+Shift ведёт себя как обычный
  // альт-дубль, поэтому allowShortcutDuplicate не передаётся вовсе.
  const typeDrag = useTrackDrag<IType>({
    onMove: (type, index) => { board.execute(typeCommands.move(type.name, index, type.id), 'moveType'); },
    onDuplicate: (type, index) => duplicateType(type, index),
    allowAltDuplicate: preferences.altDuplicateEnabled,
    columnSelector: '.tracks > [data-section-id]:not([data-section-id="empty:"]), .tracks > [data-separator-id]',
  });
  // Драг колонок исполнителей: цели-сущности по id, «Без исполнителя»
  // не считается; ярлык (Alt+Shift) поддерживается.
  const assigneeDrag = useTrackDrag<IAssignee>({
    onMove: (assignee, index) => { board.execute(assigneeCommands.move(assignee.id, index), 'moveAssignee'); },
    onDuplicate: (assignee, index) => duplicateAssignee(assignee, index),
    onShortcutDuplicate: (assignee, index) => shortcutDuplicateAssignee(assignee, index),
    allowAltDuplicate: preferences.altDuplicateEnabled,
    allowShortcutDuplicate: preferences.shortcutDuplicateEnabled,
    columnSelector: '.tracks > [data-section-id]:not([data-section-id="empty:"]), .tracks > [data-separator-id]',
  });
  return { taskDrag, trackDrag, tagDrag, typeDrag, assigneeDrag, mergeGhostRef, mergeLabelRef, duplicateTask, duplicateTrack, duplicateTag, shortcutDuplicateTag, duplicateType, duplicateAssignee, shortcutDuplicateAssignee };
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

export function typeDropGap(activeTypes: IType[], state: BoardDragApi['typeDrag'], type: IType): string {
  return columnDropGap(activeTypes, (type) => type.name, state, type);
}

export function assigneeDropGap(activeAssignees: IAssignee[], state: BoardDragApi['assigneeDrag'], assignee: IAssignee): string {
  return columnDropGap(activeAssignees, (assignee) => assignee.id, state, assignee);
}
