// Ревизии документа не пишутся здесь явно: снапшоты и touched живут
// памятью вкладки; связь «менялось ли это чужой операцией после» — забота
// вызывающего (см. remoteTouched).
import { sameBoard } from './equality';
import { pruneSelections } from './selectionCommands';
import { diffBoardContent, revertTouched, touchesOf, type SyncTouch } from '../../utils/syncOps';
import type { BoardOperation, BoardState, BoardUpdate } from './types';

interface HistoryEntry {
  board: BoardState;
  operation: BoardOperation;
  /** Затронутые операцией сущности и списки (для точечного отката). */
  touched: SyncTouch[];
  /** Ревизия документа на момент операции: относительно неё живёт undo. */
  revision: number;
}
export interface BoardHistory {
  board: BoardState;
  past: HistoryEntry[];
  future: HistoryEntry[];
}
const MAX_UNDO_STEPS = 50;

export function createHistory(board: BoardState): BoardHistory {
  return { board, past: [], future: [], };
}

export function commitBoard(
  history: BoardHistory,
  update: BoardUpdate,
  operation: BoardOperation,
  revision = 0,
): BoardHistory {
  // Подчистка членства выборок — после каждой операции: удалённые задачи
  // выпадают из скоупа, дубли срезаются (согласованность данных).
  const board = pruneSelections(update(history.board));
  if (sameBoard(history.board, board)) return history;
  const touched = touchesOf(diffBoardContent('', history.board, board));
  return {
    board,
    past: [...history.past, { board: history.board, operation, touched, revision }].slice(-MAX_UNDO_STEPS),
    future: [],
  };
}

/**
 * Undo «только своими»: назад возвращаются лишь сущности и списки,
 * затронутые собственной операцией (точечно из снимка), — чужие правки
 * других сущностей не стираются. Шаг с полностью чужой (невозможной)
 * историей молча пропускается (как при удалённой задаче).
 *
 * `remoteTouched` — регистр чужих правок: задетые ими сущности тот же
 * точечный откат не трогает.
 */
export function undoBoard(
  history: BoardHistory,
  remoteTouched?: (touch: SyncTouch, sinceRevision: number) => boolean,
): { history: BoardHistory; operation: BoardOperation } | null {
  const past = [...history.past];
  while (past.length > 0) {
    const entry = past.pop() as typeof past[number];
    const board = revertTouched(history.board, entry.board, entry.touched,
      (touch) => remoteTouched?.(touch, entry.revision) ?? false);
    if (sameBoard(history.board, board)) continue; // невозможный шаг — пропуск
    return {
      operation: entry.operation,
      history: {
        board,
        past,
        future: [...history.future, { ...entry, board: history.board }],
      },
    };
  }
  return null;
}

export function redoBoard(
  history: BoardHistory,
  remoteTouched?: (touch: SyncTouch, sinceRevision: number) => boolean,
): { history: BoardHistory; operation: BoardOperation } | null {
  const future = [...history.future];
  while (future.length > 0) {
    const entry = future.pop() as typeof future[number];
    const board = revertTouched(history.board, entry.board, entry.touched,
      (touch) => remoteTouched?.(touch, entry.revision) ?? false);
    if (sameBoard(history.board, board)) continue;
    return {
      operation: entry.operation,
      history: {
        board,
        future,
        past: [...history.past, { ...entry, board: history.board }].slice(-MAX_UNDO_STEPS),
      },
    };
  }
  return null;
}
