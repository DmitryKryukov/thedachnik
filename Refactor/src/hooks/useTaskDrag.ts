import type { PointerEvent as ReactPointerEvent } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ITask } from '../types/task';

interface DragInfo {
  task: ITask;
  width: number;
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
}

const DRAG_THRESHOLD_PX = 6;
const CLICK_SUPPRESS_MS = 200;

function findTrackElementAtPoint(x: number, y: number): HTMLElement | null {
  return (
    document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-track-id]') ??
    null
  );
}

function findDropIndex(
  trackElement: HTMLElement,
  y: number,
  draggedTaskId: string,
): number {
  const cards = trackElement.querySelectorAll<HTMLElement>('[data-task-id]');
  let index = 0;
  for (const card of cards) {
    if (card.dataset.taskId === draggedTaskId) continue;
    const rect = card.getBoundingClientRect();
    if (y > rect.top + rect.height / 2) {
      index += 1;
    }
  }
  return index;
}

interface UseTaskDragOptions {
  onMoveTask: (taskId: string, trackId: string, index?: number) => void;
}

export function useTaskDrag({ onMoveTask }: UseTaskDragOptions) {
  const [drag, setDrag] = useState<DragInfo | null>(null);
  const [targetTrackId, setTargetTrackId] = useState<string | null>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const lastDragEndRef = useRef(0);

  const startDrag = useCallback(
    (event: ReactPointerEvent<HTMLElement>, task: ITask) => {
      if (event.button !== 0) return;
      const target = event.target as HTMLElement;
      if (target.closest('button, input')) return;
      const card = target.closest('.task');
      if (!card) return;

      const rect = card.getBoundingClientRect();
      const startX = event.clientX;
      const startY = event.clientY;
      let moved = false;

      const finish = () => {
        document.removeEventListener('pointermove', handleMove);
        document.removeEventListener('pointerup', handleUp);
        document.removeEventListener('pointercancel', handleCancel);
        document.body.classList.remove('is-dragging');
        cleanupRef.current = null;
      };

      const reset = () => {
        setDrag(null);
        setTargetTrackId(null);
      };

      const handleMove = (e: PointerEvent) => {
        if (!moved) {
          if (Math.hypot(e.clientX - startX, e.clientY - startY) < DRAG_THRESHOLD_PX) {
            return;
          }
          moved = true;
          document.body.classList.add('is-dragging');
          setDrag({
            task,
            width: rect.width,
            x: e.clientX,
            y: e.clientY,
            offsetX: startX - rect.left,
            offsetY: startY - rect.top,
          });
          return;
        }
        if (ghostRef.current) {
          ghostRef.current.style.left = `${e.clientX - (startX - rect.left)}px`;
          ghostRef.current.style.top = `${e.clientY - (startY - rect.top)}px`;
        }
        const nextTrackId =
          findTrackElementAtPoint(e.clientX, e.clientY)?.dataset.trackId ?? null;
        setTargetTrackId((prev) => (prev === nextTrackId ? prev : nextTrackId));
      };

      const handleUp = (e: PointerEvent) => {
        finish();
        if (moved) {
          lastDragEndRef.current = Date.now();
          const trackElement = findTrackElementAtPoint(e.clientX, e.clientY);
          const trackId = trackElement?.dataset.trackId;
          if (trackElement && trackId) {
            const index = findDropIndex(trackElement, e.clientY, task.id);
            onMoveTask(task.id, trackId, index);
          }
        }
        reset();
      };

      const handleCancel = () => {
        finish();
        reset();
      };

      document.addEventListener('pointermove', handleMove);
      document.addEventListener('pointerup', handleUp);
      document.addEventListener('pointercancel', handleCancel);
      cleanupRef.current = finish;
    },
    [onMoveTask],
  );

  useEffect(() => () => cleanupRef.current?.(), []);

  const wasDragging = useCallback(
    () => Date.now() - lastDragEndRef.current < CLICK_SUPPRESS_MS,
    [],
  );

  return { drag, targetTrackId, ghostRef, startDrag, wasDragging };
}
