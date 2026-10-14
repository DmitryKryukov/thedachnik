import { useCallback, useRef, useState } from 'react';
import { ITask } from '../types/task';
import { ITrack } from '../types/track';

export interface UndoSnapshot {
  tasks: ITask[];
  tracks: ITrack[];
}

interface UndoEntry extends UndoSnapshot {
  label: string;
}

export interface UndoResult {
  snapshot: UndoSnapshot;
  label: string;
}

const MAX_UNDO_STEPS = 50;

function toRedoLabel(label: string): string {
  return label
    .replace(/отменён$/, 'возвращён')
    .replace(/отменено$/, 'возвращено')
    .replace(/отменена$/, 'возвращена')
    .replace(/отменены$/, 'возвращены');
}

export function useUndo() {
  const undoStackRef = useRef<UndoEntry[]>([]);
  const redoStackRef = useRef<UndoEntry[]>([]);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const capture = useCallback((snapshot: UndoSnapshot, label: string) => {
    undoStackRef.current.push({ ...snapshot, label });
    if (undoStackRef.current.length > MAX_UNDO_STEPS) {
      undoStackRef.current.shift();
    }
    redoStackRef.current = [];
    setCanUndo(true);
    setCanRedo(false);
  }, []);

  const undo = useCallback((current: UndoSnapshot): UndoResult | null => {
    const entry = undoStackRef.current.pop() ?? null;
    setCanUndo(undoStackRef.current.length > 0);
    if (!entry) return null;
    redoStackRef.current.push({ ...current, label: entry.label });
    setCanRedo(true);
    return {
      snapshot: { tasks: entry.tasks, tracks: entry.tracks },
      label: entry.label,
    };
  }, []);

  const redo = useCallback((current: UndoSnapshot): UndoResult | null => {
    const entry = redoStackRef.current.pop() ?? null;
    setCanRedo(redoStackRef.current.length > 0);
    if (!entry) return null;
    undoStackRef.current.push({ ...current, label: entry.label });
    if (undoStackRef.current.length > MAX_UNDO_STEPS) {
      undoStackRef.current.shift();
    }
    setCanUndo(true);
    return {
      snapshot: { tasks: entry.tasks, tracks: entry.tracks },
      label: toRedoLabel(entry.label),
    };
  }, []);

  return { capture, undo, redo, canUndo, canRedo };
}