import type { BoardState } from '../../../domain/board/types';

export function activeBoardTasks(board: BoardState) {
  const trackIds = new Set(board.tracks.filter((track) => !track.archived).map((track) => track.id));
  return board.tasks.filter((task) => !task.archived && trackIds.has(task.trackId));
}

export function exportableBoard(board: BoardState): BoardState {
  return { tracks: board.tracks.filter((track) => !track.archived),
    tasks: activeBoardTasks(board),     tags: (board.tags ?? []).filter((tag) => !tag.archived),
    types: (board.types ?? []).filter((type) => !type.archived),
    assignees: (board.assignees ?? []).filter((assignee) => !assignee.archived) };
}
