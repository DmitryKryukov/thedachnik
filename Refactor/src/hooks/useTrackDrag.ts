import type { PointerEvent as ReactPointerEvent } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ITrack } from '../types/track';

interface TrackDragInfo {
  track: ITrack;
  width: number;
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
}

const DRAG_THRESHOLD_PX = 6;
const CLICK_SUPPRESS_MS = 200;
const MAX_ROTATE_DEG = 10;
const ROTATE_SCALE = 0.03;

function rotationAngle(dx: number): number {
  const angle = -dx * ROTATE_SCALE;
  return Math.max(-MAX_ROTATE_DEG, Math.min(MAX_ROTATE_DEG, angle));
}

interface UseTrackDragOptions {
  onMoveTrack: (trackId: string, targetIndex: number) => void;
}

export function useTrackDrag({ onMoveTrack }: UseTrackDragOptions) {
  const [drag, setDrag] = useState<TrackDragInfo | null>(null);
  const [targetIndex, setTargetIndex] = useState<number | null>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const lastDragEndRef = useRef(0);

  const computeTargetIndex = useCallback((x: number, trackEl: HTMLElement) => {
    let index = 0;
    for (const el of document.querySelectorAll<HTMLElement>(
      '.tracks > [data-track-id]',
    )) {
      if (el === trackEl) continue;
      const rect = el.getBoundingClientRect();
      if (x > rect.left + rect.width / 2) index += 1;
    }
    return index;
  }, []);

  const startTrackDrag = useCallback(
    (event: ReactPointerEvent<HTMLElement>, track: ITrack) => {
      if (event.button !== 0) return;
      const target = event.target as HTMLElement;
      if (target.closest('button, input, a')) return;
      const header = target.closest('.track__header');
      if (!header) return;
      const trackEl = header.closest<HTMLElement>('.track');
      if (!trackEl) return;

      const rect = trackEl.getBoundingClientRect();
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
        setTargetIndex(null);
      };

      const handleMove = (e: PointerEvent) => {
        if (!moved) {
          if (
            Math.hypot(e.clientX - startX, e.clientY - startY) <
            DRAG_THRESHOLD_PX
          ) {
            return;
          }
          moved = true;
          document.body.classList.add('is-dragging');
          setDrag({
            track,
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
          ghostRef.current.style.transform = `rotate(${rotationAngle(
            e.clientX - startX,
          )}deg)`;
        }
        setTargetIndex(computeTargetIndex(e.clientX, trackEl));
      };

      const handleUp = (e: PointerEvent) => {
        finish();
        if (moved) {
          lastDragEndRef.current = Date.now();
          onMoveTrack(track.id, computeTargetIndex(e.clientX, trackEl));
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
    [onMoveTrack, computeTargetIndex],
  );

  useEffect(() => () => cleanupRef.current?.(), []);

  const wasDragging = useCallback(
    () => Date.now() - lastDragEndRef.current < CLICK_SUPPRESS_MS,
    [],
  );

  return { drag, targetIndex, ghostRef, startTrackDrag, wasDragging };
}