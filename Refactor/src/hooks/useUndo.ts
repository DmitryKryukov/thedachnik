import { useCallback, useRef, useState } from 'react';
import { ITask } from '../types/task';
import { ITrack } from '../types/track';

export interface UndoSnapshot {
  tasks: ITask[];
  tracks: ITrack[];
}

const MAX_UNDO_STEPS = 50;

export function useUndo() {
  const stackRef = useRef<UndoSnapshot[]>([]);
  const [canUndo, setCanUndo] = useState(false);

  const capture = useCallback((snapshot: UndoSnapshot) => {
    stackRef.current.push(snapshot);
    if (stackRef.current.length > MAX_UNDO_STEPS) {
      stackRef.current.shift();
    }
    setCanUndo(true);
  }, []);

  const undo = useCallback((): UndoSnapshot | null => {
    const snapshot = stackRef.current.pop() ?? null;
    setCanUndo(stackRef.current.length > 0);
    return snapshot;
  }, []);

  return { capture, undo, canUndo };
}
