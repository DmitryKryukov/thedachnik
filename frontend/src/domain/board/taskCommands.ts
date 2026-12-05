import { DEFAULT_TASK_PRIORITY, TASK_PRIORITIES, TaskStatus, type ITask, type TaskDraft, type TaskCut } from '../../types/task';
import type { TrackSort } from '../../types/track';
import { normalizeTagList, mergeTagLists } from '../../utils/tags';
import { applyCutMove, applyCutDuplicate, applyCutAddValue, matchesCut, changeCutValue, trackSortComparators, type CutSection } from '../../utils/taskCuts';
import { ensureTagEntities, completeAddedTag } from './tagCommands';
import { ensureTypeEntities, completeAddedType } from './typeCommands';
import { insertionIndex, type BoardState, type BoardUpdate, type TaskPosition } from './types';
import { isSameTaskOrder } from './equality';

export function applyMove(prev: ITask[], id: string, trackId: string, position?: TaskPosition): ITask[] {
  const moving = prev.find((task) => task.id === id);
  if (!moving) return prev;
  const rest = prev.filter((task) => task.id !== id);
  const targetTasks = rest.filter((task) => task.trackId === trackId && !task.archived);
  const index = insertionIndex(targetTasks, position);
  if (moving.trackId === trackId) {
    const current = prev.filter((task) => task.trackId === trackId && !task.archived).findIndex((task) => task.id === id);
    if (current === index) return prev;
  }
  const anchor = targetTasks[index]?.id;
  const moved = moving.trackId === trackId ? moving : { ...moving, trackId };
  return insertBefore(rest, moved, anchor);
}

function insertBefore(tasks: ITask[], task: ITask, anchor?: string): ITask[] {
  const index = tasks.findIndex((item) => item.id === anchor);
  const result = [...tasks];
  result.splice(index < 0 ? result.length : index, 0, task);
  return result;
}

export function cloneTask(task: ITask, id: string, suffix = ''): ITask {
  // Clone the complete data object so future fields and nested data survive
  // every duplicate/clipboard path without sharing mutable references.
  const clone = { ...structuredClone(task), id, title: task.title + suffix };
  // Ключ deep links живёт вместе с идентичностью: у копии (новый id) свой
  // ключ назначит сервер, а локально дубль не должен получить чужой адрес.
  if (id !== task.id) delete clone.key;
  return clone;
}

export function taskFromDraft(draft: TaskDraft, trackId: string, id: string, createdAt: Date, fallbackTitle: string): ITask {
  return { ...structuredClone(draft), id, trackId, createdAt, title: draft.title.trim() || fallbackTitle,
    description: draft.description.trim(), status: TaskStatus.Open, type: draft.type,
    priority: draft.priority, assignees: draft.assignees ? [...draft.assignees] : undefined,
    tags: normalizeTagList(draft.tags ?? []) };
}

const mapTask = (board: BoardState, id: string, update: (task: ITask) => ITask): BoardState =>
  ({ ...board, tasks: board.tasks.map((task) => task.id === id ? update(task) : task) });

// Сироты значений недопустимы ни у одного поля-сущности: теги и тип
// гарантированно получают сущности во всех путях появления задачи.
const ensureEntities = (board: BoardState, tags: readonly string[], type?: string): BoardState =>
  ensureTypeEntities(ensureTagEntities(board, tags), type ? [type] : []);

function sortMatching(board: BoardState, matches: (task: ITask) => boolean, sort: TrackSort): BoardState {
  const indices: number[] = [];
  const selected = board.tasks.filter((task, index) => {
    if (!matches(task)) return false;
    indices.push(index);
    return true;
  }).sort(trackSortComparators[sort]);
  if (indices.length < 2) return board;
  const tasks = [...board.tasks];
  indices.forEach((index, i) => { tasks[index] = selected[i]; });
  return { ...board, tasks };
}

function cutIndex(board: BoardState, cut: TaskCut, target: CutSection, position: TaskPosition, exclude?: string): number {
  return insertionIndex(board.tasks.filter((task) => task.id !== exclude && !task.archived && matchesCut(task, cut, target.key)), position);
}

export const taskCommands = {
  create: (task: ITask): BoardUpdate => (board) =>
    ensureEntities(board.tracks.some((track) => track.id === task.trackId && !track.archived)
      ? { ...board, tasks: [task, ...board.tasks] } : board, task.tags ?? [], task.type),
  update: (id: string, draft: TaskDraft): BoardUpdate => (board) => {
    const current = board.tasks.find((task) => task.id === id);
    if (!current) return board;
    const targetTrack = draft.trackId && draft.trackId !== current.trackId
      ? board.tracks.find((track) => track.id === draft.trackId && !track.archived)
      : undefined;
    const updated = mapTask(board, id, (task) => ({
      ...task, ...structuredClone(draft), id: task.id,
      trackId: targetTrack ? targetTrack.id : task.trackId, status: task.status,
      createdAt: task.createdAt, archived: task.archived,
      title: draft.title.trim(), description: draft.description.trim(), type: draft.type,
      priority: draft.priority, assignees: draft.assignees ? [...draft.assignees] : undefined,
      tags: normalizeTagList(draft.tags ?? []),
    }));
    const moved = targetTrack ? applyMove(updated.tasks, id, targetTrack.id, 0) : updated.tasks;
    const completed = targetTrack?.completeOnMove
      ? moved.map((task) => task.id === id && task.status !== TaskStatus.Closed ? { ...task, status: TaskStatus.Closed } : task)
      : moved;
    return ensureEntities({ ...updated, tasks: completed }, draft.tags ?? [], draft.type);
  },
  archive: (id: string): BoardUpdate => (board) => mapTask(board, id, (task) => ({ ...task, archived: true })),
  // Архивировать задачи по предикату — «Архивировать задачи» колонки
  // «Без …» (задачи без значения разреза). Предикат — чистая функция
  // домена (matchesCut), архивируются только неархив задачи.
  archiveWhere: (matches: (task: ITask) => boolean): BoardUpdate => (board) =>
    ({ ...board, tasks: board.tasks.map((task) =>
      !task.archived && matches(task) ? { ...task, archived: true } : task) }),
  toggle: (id: string): BoardUpdate => (board) => mapTask(board, id, (task) => ({ ...task,
    status: task.status === TaskStatus.Closed ? TaskStatus.Open : TaskStatus.Closed })),
  move: (id: string, trackId: string, position?: TaskPosition): BoardUpdate => (board) => {
    const target = board.tracks.find((track) => track.id === trackId && !track.archived);
    const moving = board.tasks.find((task) => task.id === id && !task.archived);
    if (!target || !moving) return board;
    let tasks = applyMove(board.tasks, id, trackId, position);
    if (isSameTaskOrder(board.tasks, tasks)) return board;
    // Reordering within a track is not entering it. Duplication/merge use
    // different commands and never trigger completion.
    if (moving.trackId !== trackId && target.completeOnMove && moving.status !== TaskStatus.Closed) {
      tasks = tasks.map((task) => task.id === id ? { ...task, status: TaskStatus.Closed } : task);
    }
    return { ...board, tasks };
  },
  // «Перенести задачи» колонки: перенос всех задач секции-источника в
  // секцию-цель. В разрезе «по трекам» — смена trackId и физическая
  // вставка всех перенесённых задач в начало трека-цели. В остальных
  // разрезах — смена значения поля (changeCutValue) с сохранением места
  // задачи в хранилище (порядок в секции производный). Одна undo-точка;
  // пустой источник или цель-линия — no-op без изменения доски.
  moveColumn: (cut: TaskCut, source: CutSection, target: CutSection): BoardUpdate => (board) => {
    if (cut === 'track') {
      if (source.key === target.key) return board;
      const targetTrack = board.tracks.find((track) => track.id === target.key && !track.archived && !track.separator);
      if (!targetTrack) return board;
      const moving = board.tasks.filter((task) => !task.archived && task.trackId === source.key);
      if (moving.length === 0) return board;
      const moved = moving.map((task) => ({ ...task, trackId: target.key }));
      const rest = board.tasks.filter((task) => !(task.trackId === source.key && !task.archived));
      const anchorIndex = rest.findIndex((task) => task.trackId === target.key && !task.archived);
      const tasks = [...rest];
      tasks.splice(anchorIndex < 0 ? tasks.length : anchorIndex, 0, ...moved);
      return { ...board, tasks };
    }
    let changed = false;
    const tasks = board.tasks.map((task) => {
      if (task.archived || !matchesCut(task, cut, source.key)) return task;
      const next = changeCutValue(task, cut, source, target);
      if (next !== task) changed = true;
      return next;
    });
    return changed ? { ...board, tasks } : board;
  },
  insert: (task: ITask, trackId: string, position?: TaskPosition): BoardUpdate => (board) => {
    if (!board.tracks.some((track) => track.id === trackId && !track.archived)) return board;
    const targets = board.tasks.filter((item) => item.trackId === trackId && !item.archived);
    const inserted = insertBefore(board.tasks, { ...task, trackId }, targets[insertionIndex(targets, position)]?.id);
    return ensureEntities({ ...board, tasks: inserted }, task.tags ?? [], task.type);
  },
  insertAfter: (anchorId: string, task: ITask): BoardUpdate => (board) => {
    const index = board.tasks.findIndex((item) => item.id === anchorId);
    const tasks = [...board.tasks];
    tasks.splice(index < 0 ? tasks.length : index + 1, 0, task);
    return ensureEntities({ ...board, tasks }, task.tags ?? [], task.type);
  },
  add: (tasks: ITask[]): BoardUpdate => (board) =>
    tasks.reduce(
      (current, task) => ensureEntities(current, task.tags ?? [], task.type),
      { ...board, tasks: [...tasks, ...board.tasks] },
    ),
  archiveTrack: (trackId: string): BoardUpdate => (board) => ({ ...board,
    tasks: board.tasks.map((task) => task.trackId === trackId ? { ...task, archived: true } : task) }),
  sortTrack: (trackId: string, sort: TrackSort): BoardUpdate => (board) =>
    sortMatching(board, (task) => !task.archived && task.trackId === trackId, sort),
  sortSection: (cut: TaskCut, key: string, sort: TrackSort): BoardUpdate => (board) => {
    const activeTracks = new Set(board.tracks.filter((track) => !track.archived && !track.excludedFromCuts).map((track) => track.id));
    return sortMatching(board, (task) => !task.archived && activeTracks.has(task.trackId) && matchesCut(task, cut, key), sort);
  },
  cutMove: (id: string, cut: TaskCut, source: CutSection | null, target: CutSection, position?: TaskPosition): BoardUpdate => (board) => {
    const tasks = applyCutMove(board.tasks, id, cut, source, target, cutIndex(board, cut, target, position, id));
    // Автозавершение — только на перенос в колонку (не на дубль по Alt).
    return { ...board, tasks: cut === 'tag' ? completeAddedTag(board, tasks, id, target.title)
      : cut === 'type' ? completeAddedType(board, tasks, id, target.title) : tasks };
  },
  cutDuplicate: (task: ITask, cut: TaskCut, source: CutSection | null, target: CutSection, position?: TaskPosition): BoardUpdate => (board) =>
    ensureEntities({ ...board,
      tasks: applyCutDuplicate(board.tasks, task, cut, source, target, cutIndex(board, cut, target, position)) },
    task.tags ?? [], task.type),
  cutAdd: (id: string, cut: TaskCut, target: CutSection): BoardUpdate => (board) => {
    const tasks = applyCutAddValue(board.tasks, id, cut, target);
    // Команд-добавление — вторая сценарная точка автоматики наряду с переносом.
    return { ...board, tasks: cut === 'tag' ? completeAddedTag(board, tasks, id, target.title) : tasks };
  },
  merge: (sourceId: string, targetId: string): BoardUpdate => (board) => {
    const source = board.tasks.find((task) => task.id === sourceId && !task.archived);
    const target = board.tasks.find((task) => task.id === targetId && !task.archived);
    if (!source || !target || sourceId === targetId) return board;
    const assignees = [...new Set([...(target.assignees ?? []), ...(source.assignees ?? [])])];
    const priority = TASK_PRIORITIES[Math.max(
      TASK_PRIORITIES.indexOf(target.priority ?? DEFAULT_TASK_PRIORITY),
      TASK_PRIORITIES.indexOf(source.priority ?? DEFAULT_TASK_PRIORITY),
    )];
    const merged = { ...target, title: `${target.title.trim()} / ${source.title.trim()}`,
      description: [target.description.trim(), source.description.trim()].filter(Boolean).join('\n\n———\n\n'),
      // Исполнители объединяются по id: target-first, дубли исчезают.
      assignees: assignees.length ? assignees : undefined, priority,
      tags: mergeTagLists(target.tags ?? [], source.tags ?? []) };
    // Слияние не включает автоматизацию тегов, но обязано оставить доску
    // без сирот: объединённые теги получают сущности.
    return ensureTagEntities(
      { ...board, tasks: board.tasks.filter((task) => task.id !== sourceId).map((task) => task.id === targetId ? merged : task) },
      merged.tags ?? []);
  },
};
