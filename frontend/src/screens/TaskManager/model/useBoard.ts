import { useCallback, useEffect, useRef, useState } from 'react';
import { commitBoard, createHistory, redoBoard, undoBoard, type BoardHistory } from '../../../domain/board/history';
import type { BoardOperation, BoardUpdate } from '../../../domain/board/types';
import { loadBoard, onSyncError, saveBoard, type BoardLoadResult } from '../../../utils/boardRepository';

export function useBoard() {
  // Доска грузится с сервера: до резолва экран не рисуется (гейт в
  // TaskManager), кэш служит только офлайн-фолбэком.
  const [loaded, setLoaded] = useState<BoardLoadResult | null>(null);
  const [history, setHistory] = useState<BoardHistory>(() => createHistory({ tracks: [], tasks: [], tags: [], types: [], assignees: [] }));
  const historyRef = useRef(history);
  const [storageError, setStorageError] = useState<unknown>(undefined);

  useEffect(() => {
    let stale = false;
    loadBoard().then((result) => {
      if (stale) return;
      setLoaded(result);
      // historyRef должен перейти на загруженную доску вместе со стейтом:
      // иначе execute читает пустой реф и все команды — no-op.
      const next = createHistory(result.board);
      historyRef.current = next;
      setHistory(next);
      if (result.error) setStorageError(result.error);
    });
    return () => {
      stale = true;
    };
  }, []);

  // Ошибки фоновой синхронизации (PUT) приходят событиями: каждая новая
  // ошибка — отдельное значение, чтобы тост и баннер срабатывали снова.
  useEffect(
    () => onSyncError((error) => setStorageError(error)),
    [],
  );

  const persist = useCallback((next: BoardHistory, recover = false) => {
    const saved = saveBoard(next.board, recover);
    setStorageError(saved.ok ? undefined : saved.error);
    historyRef.current = next;
    setHistory(next);
  }, []);

  useEffect(() => {
    if (!loaded?.migrated || loaded.error) return;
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
    loading: loaded === null,
    canUndo: history.past.length > 0, canRedo: history.future.length > 0 };
}

export type BoardApi = ReturnType<typeof useBoard>;
