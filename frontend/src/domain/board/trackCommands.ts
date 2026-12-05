import type { ITrack } from '../../types/track';
import type { ITask } from '../../types/task';
import type { BoardUpdate } from './types';
import { isSeparatorName } from '../../utils/separatorName';

/** Трек держит задачи (включая архивные — они тоже блокируют сепаратора). */
function trackHoldsTasks(board: Parameters<BoardUpdate>[0], id: string): boolean {
  return board.tasks.some((task) => task.trackId === id);
}

function withoutTags(task: ITask, names: ReadonlySet<string>): ITask {
  if (!task.tags?.some((tag) => names.has(tag.toLowerCase()))) return task;
  const rest = task.tags.filter((tag) => !names.has(tag.toLowerCase()));
  const next = { ...task };
  if (rest.length) next.tags = rest;
  else delete next.tags;
  return next;
}

function withoutTypes(task: ITask, names: ReadonlySet<string>): ITask {
  if (task.type === undefined || !names.has(task.type.toLowerCase())) return task;
  const next = { ...task, type: undefined };
  delete next.type;
  return next;
}

function withoutAssignees(task: ITask, ids: ReadonlySet<string>): ITask {
  if (!task.assignees?.some((id) => ids.has(id))) return task;
  const rest = task.assignees.filter((id) => !ids.has(id));
  const next = { ...task };
  if (rest.length) next.assignees = rest;
  else delete next.assignees;
  return next;
}

export function insertTrackAt(tracks: ITrack[], track: ITrack, index: number, active = false): ITrack[] {
  let physicalIndex = Math.max(0, Math.min(index, tracks.length));
  if (active) {
    const targets = tracks.filter((item) => !item.archived);
    const anchor = targets[Math.max(0, index)];
    physicalIndex = anchor ? tracks.indexOf(anchor) : tracks.length;
  }
  const next = [...tracks];
  next.splice(physicalIndex, 0, track);
  return next;
}

export function cloneTrack(track: ITrack, id: string, suffix = ''): ITrack {
  return { ...structuredClone(track), id, name: track.name + suffix, archived: undefined };
}

export const trackCommands = {
  // Новый трек задач не держит: дефис-имя делает его сепаратором. Правило
  // живёт в команде, чтобы ни один путь создания не забыл о политике.
  create: (track: ITrack): BoardUpdate => (board) => {
    const next: ITrack = { ...track };
    if (isSeparatorName(track.name)) next.separator = true;
    return { ...board, tracks: [...board.tracks, next] };
  },
  update: (id: string, patch: Partial<Omit<ITrack, 'id'>>): BoardUpdate => (board) =>
    ({
      ...board,
      tracks: board.tracks.map((track) => {
        if (track.id !== id) return track;
        if (patch.name === undefined) return { ...track, ...patch };
        // Смена имени применяет правило сепаратора: дефис-имя превращает
        // пустой трек в линию, задачи (включая архивные) блокируют.
        const separator = isSeparatorName(patch.name) && !trackHoldsTasks(board, id);
        const next: ITrack = { ...track, ...patch };
        if (separator) next.separator = true;
        else delete next.separator;
        return next;
      }),
    }),
  // Настоящее удаление сепаратора: задач у него нет (инвариант правила),
  // чистить нечего. Undo возвращает снимок доски целиком.
  remove: (id: string): BoardUpdate => (board) =>
    ({ ...board, tracks: board.tracks.filter((track) => track.id !== id) }),
  archive: (id: string): BoardUpdate => (board) =>
    ({ ...board, tracks: board.tracks.map((track) => track.id === id ? { ...track, archived: true } : track) }),
  duplicate: (track: ITrack, tasks: ITask[], index: number, activeIndex = false): BoardUpdate => (board) =>
    ({ ...board, tracks: insertTrackAt(board.tracks, track, index, activeIndex), tasks: [...board.tasks, ...tasks] }),
  move: (id: string, targetIndex: number): BoardUpdate => (board) => {
    const dragged = board.tracks.find((track) => track.id === id && !track.archived);
    if (!dragged) return board;
    const active = board.tracks.filter((track) => !track.archived && track.id !== id);
    active.splice(Math.max(0, Math.min(targetIndex, active.length)), 0, dragged);
    let index = 0;
    return { ...board, tracks: board.tracks.map((track) => track.archived ? track : active[index++]) };
  },
};

export const boardCommands = {
  replace: (board: Parameters<BoardUpdate>[0]): BoardUpdate => () => board,
  archiveAll: (): BoardUpdate => (board) => ({
    selections: board.selections,
    tracks: board.tracks.map((track) => track.archived ? track : { ...track, archived: true }),
    tags: board.tags.map((tag) => tag.archived ? tag : { ...tag, archived: true }),
    types: board.types.map((type) => type.archived ? type : { ...type, archived: true }),
    assignees: (board.assignees ?? []).map((assignee) => assignee.archived ? assignee : { ...assignee, archived: true }),
    tasks: board.tasks.map((task) => task.archived ? task : { ...task, archived: true }),
  }),
  deleteArchive: (): BoardUpdate => (board) => {
    const archivedTracks = new Set(board.tracks.filter((track) => track.archived).map((track) => track.id));
    // Архивные сущности удаляются вместе с их значениями на задачах:
    // строк-сирот без сущности доска не оставляет.
    const archivedTags = new Set(board.tags.filter((tag) => tag.archived).map((tag) => tag.name.toLowerCase()));
    const archivedTypes = new Set(board.types.filter((type) => type.archived).map((type) => type.name.toLowerCase()));
    const archivedAssignees = new Set((board.assignees ?? []).filter((assignee) => assignee.archived).map((assignee) => assignee.id));
    return {
      selections: board.selections,
      tracks: board.tracks.filter((track) => !track.archived),
      tags: board.tags.filter((tag) => !tag.archived),
      types: board.types.filter((type) => !type.archived),
      assignees: (board.assignees ?? []).filter((assignee) => !assignee.archived),
      tasks: board.tasks
        .filter((task) => !task.archived && !archivedTracks.has(task.trackId))
        .map((task) => withoutAssignees(withoutTypes(withoutTags(task, archivedTags), archivedTypes), archivedAssignees)),
    };
  },
};
