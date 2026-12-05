import { sameBoard } from './equality';
import { pruneSelections } from './selectionCommands';
import type { BoardOperation, BoardState, BoardUpdate } from './types';

interface HistoryEntry { board: BoardState; operation: BoardOperation }
export interface BoardHistory {
  board: BoardState;
  past: HistoryEntry[];
  future: HistoryEntry[];
}
const MAX_UNDO_STEPS = 50;

export function createHistory(board: BoardState): BoardHistory {
  return { board, past: [], future: [] };
}

export function commitBoard(history: BoardHistory, update: BoardUpdate, operation: BoardOperation): BoardHistory {
  // Подчистка членства выборок — после каждой операции: удалённые задачи
  // выпадают из скоупа, дубли срезаются (согласованность данных).
  const board = pruneSelections(update(history.board));
  if (sameBoard(history.board, board)) return history;
  return { board, past: [...history.past, { board: history.board, operation }].slice(-MAX_UNDO_STEPS), future: [] };
}

export function undoBoard(history: BoardHistory): { history: BoardHistory; operation: BoardOperation } | null {
  const entry = history.past[history.past.length - 1];
  if (!entry) return null;
  return {
    operation: entry.operation,
    history: { board: entry.board, past: history.past.slice(0, -1),
      future: [...history.future, { board: history.board, operation: entry.operation }] },
  };
}

export function redoBoard(history: BoardHistory): { history: BoardHistory; operation: BoardOperation } | null {
  const entry = history.future[history.future.length - 1];
  if (!entry) return null;
  return {
    operation: entry.operation,
    history: { board: entry.board, future: history.future.slice(0, -1),
      past: [...history.past, { board: history.board, operation: entry.operation }].slice(-MAX_UNDO_STEPS) },
  };
}
