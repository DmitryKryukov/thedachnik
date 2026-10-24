import { useCallback, useEffect, useRef, useState } from 'react';
import { commitBoard, createHistory, redoBoard, undoBoard, type BoardHistory } from '../../../domain/board/history';
import type { BoardOperation, BoardUpdate } from '../../../domain/board/types';
import { loadBoard, saveBoard } from '../../../utils/boardRepository';

export function useBoard() {
  const [loaded] = useState(loadBoard);
  const [history, setHistory] = useState(() => createHistory(loaded.board));
  const historyRef = useRef(history);
  const [storageError, setStorageError] = useState<unknown>(loaded.error);

  const persist = useCallback((next: BoardHistory, recover = false) => {
    const saved = saveBoard(next.board, recover);
    setStorageError(saved.ok ? undefined : saved.error);
    historyRef.current = next;
    setHistory(next);
  }, []);

  useEffect(() => {
    if (!loaded.migrated || loaded.error) return;
    const saved = saveBoard(loaded.board);
    if (!saved.ok) setStorageError(saved.error);
  }, [loaded]);

  const execute = useCallback((update: BoardUpdate, operation: BoardOperation, recover = false): boolean => {
    const current = historyRef.current;
    const next = commitBoard(current, update, operation);
    if (next === current) {
      if (recover) persist(next, true);
      return false;
    }
    persist(next, recover);
    return true;
  }, [persist]);

  const undo = useCallback(() => {
    const result = undoBoard(historyRef.current);
    if (!result) return null;
    persist(result.history);
    return result.operation;
  }, [persist]);
  const redo = useCallback(() => {
    const result = redoBoard(historyRef.current);
    if (!result) return null;
    persist(result.history);
    return result.operation;
  }, [persist]);
  const read = useCallback(() => historyRef.current.board, []);

  return { state: history.board, read, execute, undo, redo, storageError,
    canUndo: history.past.length > 0, canRedo: history.future.length > 0 };
}

export type BoardApi = ReturnType<typeof useBoard>;
