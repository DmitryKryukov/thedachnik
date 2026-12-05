import type { BoardState } from '../../../domain/board/types';

export function activeBoardTasks(board: BoardState) {
  const trackIds = new Set(board.tracks.filter((track) => !track.archived).map((track) => track.id));
  return board.tasks.filter((task) => !task.archived && trackIds.has(task.trackId));
}

export function exportableBoard(board: BoardState): BoardState {
  const tasks = activeBoardTasks(board);
  const ids = new Set(tasks.map((task) => task.id));
  return { tracks: board.tracks.filter((track) => !track.archived),
    tasks,     tags: (board.tags ?? []).filter((tag) => !tag.archived),
    types: (board.types ?? []).filter((type) => !type.archived),
    assignees: (board.assignees ?? []).filter((assignee) => !assignee.archived),
    // Выборки выгружаются с членством, сузившимся до выгружаемых задач;
    // пустые выборки при этом не выбрасываются (эталон: важно сохранить
    // состав выборок, а не только занятые).
    selections: (board.selections ?? [])
      .map((selection) => ({ ...selection, taskIds: selection.taskIds.filter((taskId) => ids.has(taskId)) })) };
}
