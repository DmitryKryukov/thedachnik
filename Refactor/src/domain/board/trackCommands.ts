import type { ITrack } from '../../types/track';
import type { ITask } from '../../types/task';
import type { BoardUpdate } from './types';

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
  create: (track: ITrack): BoardUpdate => (board) => ({ ...board, tracks: [...board.tracks, track] }),
  update: (id: string, patch: Partial<Omit<ITrack, 'id'>>): BoardUpdate => (board) =>
    ({ ...board, tracks: board.tracks.map((track) => track.id === id ? { ...track, ...patch } : track) }),
  archive: (id: string): BoardUpdate => (board) =>
    ({ ...board, tracks: board.tracks.map((track) => track.id === id ? { ...track, archived: true } : track) }),
  duplicate: (track: ITrack, tasks: ITask[], index: number, activeIndex = false): BoardUpdate => (board) =>
    ({ tracks: insertTrackAt(board.tracks, track, index, activeIndex), tasks: [...board.tasks, ...tasks] }),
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
    tracks: board.tracks.map((track) => track.archived ? track : { ...track, archived: true }),
    tasks: board.tasks.map((task) => task.archived ? task : { ...task, archived: true }),
  }),
  deleteArchive: (): BoardUpdate => (board) => {
    const archived = new Set(board.tracks.filter((track) => track.archived).map((track) => track.id));
    return { tracks: board.tracks.filter((track) => !track.archived),
      tasks: board.tasks.filter((task) => !task.archived && !archived.has(task.trackId)) };
  },
};
