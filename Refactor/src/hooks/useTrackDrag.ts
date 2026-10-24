import type { PointerEvent as ReactPointerEvent } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ITrack } from '../types/track';
import { startDragAutoScroll } from './dragAutoScroll';

interface TrackDragInfo {
  track: ITrack;
  width: number;
  // Расстояние от верха заголовка трека до низа кнопки «Добавить задачу»,
  // измеренное на треке доски: потолок высоты госта при перетягивании.
  maxHeight: number | null;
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
  onDuplicateTrack: (track: ITrack, targetIndex: number) => void;
  // Дублирование с зажатым альтом: выключается свитчем
  // «Дублировать с зажатым альтом» в настройках — тогда альт-драг
  // переносит трек как обычный драг.
  allowAltDuplicate?: boolean;
}

export function useTrackDrag({
  onMoveTrack,
  onDuplicateTrack,
  allowAltDuplicate = true,
}: UseTrackDragOptions) {
  const [drag, setDrag] = useState<TrackDragInfo | null>(null);
  const [targetIndex, setTargetIndex] = useState<number | null>(null);
  const [duplicateIndex, setDuplicateIndex] = useState<number | null>(null);
  const [isCopy, setIsCopy] = useState(false);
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

  const computeDuplicateIndex = useCallback((x: number, trackEl: HTMLElement) => {
    let index = 0;
    for (const el of document.querySelectorAll<HTMLElement>(
      '.tracks > [data-track-id]',
    )) {
      const rect = el.getBoundingClientRect();
      if (el === trackEl) {
        if (x > rect.left + rect.width / 2) index += 1;
        continue;
      }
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
      let pointer = { clientX: startX, clientY: startY, altKey: event.altKey };
      let stopAutoScroll: (() => void) | undefined;

      const finish = () => {
        stopAutoScroll?.();
        document.removeEventListener('pointermove', handleMove);
        document.removeEventListener('pointerup', handleUp);
        document.removeEventListener('pointercancel', handleCancel);
        document.removeEventListener('keydown', handleKeyDown);
        document.removeEventListener('keyup', handleModifiers);
        document.body.classList.remove('is-dragging');
        document.body.classList.remove('is-alt-copy');
        cleanupRef.current = null;
      };

      const reset = () => {
        setDrag(null);
        setTargetIndex(null);
        setDuplicateIndex(null);
        setIsCopy(false);
      };

      const handleMove = (e: PointerEvent) => {
        pointer = { clientX: e.clientX, clientY: e.clientY, altKey: e.altKey };
        if (!moved) {
          if (
            Math.hypot(e.clientX - startX, e.clientY - startY) <
            DRAG_THRESHOLD_PX
          ) {
            return;
          }
          moved = true;
          document.body.classList.add('is-dragging');
          document.body.classList.toggle('is-alt-copy', allowAltDuplicate && event.altKey);
          const addTask = trackEl.querySelector<HTMLElement>('.track__add-task');
          const maxHeight = addTask
            ? addTask.getBoundingClientRect().bottom -
              header.getBoundingClientRect().top
            : null;
          setDrag({
            track,
            width: rect.width,
            maxHeight,
            x: e.clientX,
            y: e.clientY,
            offsetX: startX - rect.left,
            offsetY: startY - rect.top,
          });
          stopAutoScroll = startDragAutoScroll({
            getPointer: () => pointer,
            onScroll: () => updateTarget(),
          });
        }
        if (ghostRef.current) {
          ghostRef.current.style.left = `${e.clientX - (startX - rect.left)}px`;
          ghostRef.current.style.top = `${e.clientY - (startY - rect.top)}px`;
          ghostRef.current.style.transform = `rotate(${rotationAngle(
            e.clientX - startX,
          )}deg)`;
        }
        updateTarget();
      };

      const updateTarget = () => {
        const altActive = allowAltDuplicate && pointer.altKey;
        document.body.classList.toggle('is-alt-copy', altActive);
        setTargetIndex(computeTargetIndex(pointer.clientX, trackEl));
        setDuplicateIndex(
          altActive ? computeDuplicateIndex(pointer.clientX, trackEl) : null,
        );
        setIsCopy(altActive);
      };

      const handleUp = (e: PointerEvent) => {
        finish();
        if (moved) {
          lastDragEndRef.current = Date.now();
          if (allowAltDuplicate && e.altKey) {
            onDuplicateTrack(track, computeDuplicateIndex(e.clientX, trackEl));
          } else {
            onMoveTrack(track.id, computeTargetIndex(e.clientX, trackEl));
          }
        }
        reset();
      };

      const handleCancel = () => {
        finish();
        reset();
      };

      const handleModifiers = (e: KeyboardEvent) => {
        pointer.altKey = e.altKey;
        if (moved && e.key === 'Alt') updateTarget();
      };

      // Esc во время перетаскивания отменяет перенос трека: трек остаётся
      // там, где был, точка undo/redo не создаётся. Метка lastDragEndRef
      // гасит последующий клик по заголовку, чтобы он не открыл модалку трека.
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key !== 'Escape') { handleModifiers(e); return; }
        e.preventDefault();
        e.stopPropagation();
        lastDragEndRef.current = Date.now();
        handleCancel();
      };

      document.addEventListener('pointermove', handleMove);
      document.addEventListener('pointerup', handleUp);
      document.addEventListener('pointercancel', handleCancel);
      document.addEventListener('keydown', handleKeyDown);
      document.addEventListener('keyup', handleModifiers);
      cleanupRef.current = finish;
    },
    [onMoveTrack, onDuplicateTrack, computeTargetIndex, computeDuplicateIndex, allowAltDuplicate],
  );

  useEffect(() => () => cleanupRef.current?.(), []);

  const wasDragging = useCallback(
    () => Date.now() - lastDragEndRef.current < CLICK_SUPPRESS_MS,
    [],
  );

  return { drag, targetIndex, duplicateIndex, isCopy, ghostRef, startTrackDrag, wasDragging };
}
