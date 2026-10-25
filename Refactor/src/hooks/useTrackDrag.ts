import type { PointerEvent as ReactPointerEvent } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ITrack } from '../types/track';
import { startDragAutoScroll } from './dragAutoScroll';

interface ColumnDragInfo<T> {
  entity: T;
  width: number;
  // Расстояние от верха заголовка колонки до низа кнопки «Добавить задачу»,
  // измеренное на колонке доски: потолок высоты госта при перетягивании.
  maxHeight: number | null;
  // Минимальная высота госта: только у линий-сепараторов — равна
  // максимальному потолку высоты гост-колонок доски, чтобы высота линии
  // сохранялась при переносе.
  minHeight: number | null;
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

// Общий драг колонок ленты: треки (селектор по data-track-id) и теги
// (колонки тег-разреза без «Без тегов» — селектор передаётся вызывающим).
interface UseColumnDragOptions<T> {
  onMove: (entity: T, targetIndex: number) => void;
  onDuplicate: (entity: T, targetIndex: number) => void;
  // Дублирование с зажатым альтом: выключается свитчем
  // «Дублировать с зажатым альтом» в настройках — тогда альт-драг
  // переносит колонку как обычный драг.
  allowAltDuplicate?: boolean;
  // Дубль-ярлык с зажатым Alt+Shift: копия сущности без копирования
  // содержимого (у тегов задачи получают дополнительный тег). Когда
  // свитч выключен, Alt+Shift ведёт себя как обычный альт-дубль.
  allowShortcutDuplicate?: boolean;
  onShortcutDuplicate?: (entity: T, targetIndex: number) => void;
  /** Селектор колонок-целей: считаются середины этих элементов. */
  columnSelector: string;
  rootSelector?: string;
  headerSelector?: string;
  addTaskSelector?: string;
}

/** Опции старта драга колонки: у линий-сепараторов шапки не требуется. */
export interface ColumnDragStartOptions {
  /** Граб из любой точки колонки: pointerdown ищет корень без шапки. */
  fullColumn?: boolean;
}

export function useTrackDrag<T extends { separator?: boolean } = ITrack>({
  onMove,
  onDuplicate,
  allowAltDuplicate = true,
  allowShortcutDuplicate = false,
  onShortcutDuplicate,
  columnSelector,
  rootSelector = '.track',
  headerSelector = '.track__header',
  addTaskSelector = '.track__add-task',
}: UseColumnDragOptions<T>) {
  const [drag, setDrag] = useState<ColumnDragInfo<T> | null>(null);
  const [targetIndex, setTargetIndex] = useState<number | null>(null);
  const [duplicateIndex, setDuplicateIndex] = useState<number | null>(null);
  const [isCopy, setIsCopy] = useState(false);
  const ghostRef = useRef<HTMLDivElement>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const lastDragEndRef = useRef(0);

  const computeTargetIndex = useCallback((x: number, columnEl: HTMLElement) => {
    let index = 0;
    for (const el of document.querySelectorAll<HTMLElement>(columnSelector)) {
      if (el === columnEl) continue;
      const rect = el.getBoundingClientRect();
      if (x > rect.left + rect.width / 2) index += 1;
    }
    return index;
  }, [columnSelector]);

  const computeDuplicateIndex = useCallback((x: number, columnEl: HTMLElement) => {
    let index = 0;
    for (const el of document.querySelectorAll<HTMLElement>(columnSelector)) {
      const rect = el.getBoundingClientRect();
      const past = x > rect.left + rect.width / 2;
      if (el === columnEl) {
        if (past) index += 1;
        continue;
      }
      if (past) index += 1;
    }
    return index;
  }, [columnSelector]);

  const startDrag = useCallback(
    (event: ReactPointerEvent<HTMLElement>, entity: T,
      options: ColumnDragStartOptions = {}) => {
      if (event.button !== 0) return;
      const target = event.target as HTMLElement;
      if (target.closest('button, input, a')) return;
      const header = target.closest(headerSelector);
      const columnEl = (options.fullColumn ? target : header)
        ?.closest<HTMLElement>(rootSelector);
      if (!columnEl) return;

      const rect = columnEl.getBoundingClientRect();
      const startX = event.clientX;
      const startY = event.clientY;
      let moved = false;
      let pointer = { clientX: startX, clientY: startY, altKey: event.altKey, shiftKey: event.shiftKey };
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
        pointer = { clientX: e.clientX, clientY: e.clientY, altKey: e.altKey, shiftKey: e.shiftKey };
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
          const addTask = columnEl.querySelector<HTMLElement>(addTaskSelector);
          const maxHeight = addTask
            ? addTask.getBoundingClientRect().bottom -
              (header?.getBoundingClientRect().top ?? 0)
            : null;
          // Линия-сепаратор: высота госта сохраняется — минимальная высота
          // линии равна максимальному потолку высоты гост-колонок доски
          // (те же замеры «верх заголовка — низ кнопки добавить задачу»).
          const minHeight = entity.separator
            ? Math.max(0, ...Array.from(
                document.querySelectorAll<HTMLElement>(columnSelector),
              )
                .filter((col) => !col.matches('[data-separator-id]'))
                .map((col) => {
                  const btn = col.querySelector<HTMLElement>(addTaskSelector);
                  return btn
                    ? btn.getBoundingClientRect().bottom - col.getBoundingClientRect().top
                    : 0;
                }))
            : null;
          setDrag({
            entity,
            width: rect.width,
            maxHeight,
            minHeight,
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
          // Линия-сепаратор при переносе не поворачивается: вращение —
          // семантика колонок с содержимым, у линии оно не играет.
          if (!entity.separator) {
            ghostRef.current.style.transform = `rotate(${rotationAngle(
              e.clientX - startX,
            )}deg)`;
          } else {
            ghostRef.current.style.transform = '';
          }
        }
        updateTarget();
      };

      const updateTarget = () => {
        const altActive = allowAltDuplicate && pointer.altKey;
        document.body.classList.toggle('is-alt-copy', altActive);
        setTargetIndex(computeTargetIndex(pointer.clientX, columnEl));
        setDuplicateIndex(
          altActive ? computeDuplicateIndex(pointer.clientX, columnEl) : null,
        );
        setIsCopy(altActive);
      };

      const handleUp = (e: PointerEvent) => {
        finish();
        if (moved) {
          lastDragEndRef.current = Date.now();
          if (allowAltDuplicate && e.altKey && e.shiftKey && allowShortcutDuplicate && onShortcutDuplicate) {
            onShortcutDuplicate(entity, computeDuplicateIndex(e.clientX, columnEl));
          } else if (allowAltDuplicate && e.altKey) {
            onDuplicate(entity, computeDuplicateIndex(e.clientX, columnEl));
          } else {
            onMove(entity, computeTargetIndex(e.clientX, columnEl));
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
        pointer.shiftKey = e.shiftKey;
        if (moved && (e.key === 'Alt' || e.key === 'Shift')) updateTarget();
      };

      // Esc во время перетаскивания отменяет перенос: колонка остаётся
      // там, где была, точка undo/redo не создаётся. Метка lastDragEndRef
      // гасит последующий клик по заголовку, чтобы он не открыл модалку.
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
    [onMove, onDuplicate, onShortcutDuplicate, computeTargetIndex, computeDuplicateIndex, allowAltDuplicate,
      allowShortcutDuplicate, columnSelector, rootSelector, headerSelector, addTaskSelector],
  );

  useEffect(() => () => cleanupRef.current?.(), []);

  const wasDragging = useCallback(
    () => Date.now() - lastDragEndRef.current < CLICK_SUPPRESS_MS,
    [],
  );

  return { drag, targetIndex, duplicateIndex, isCopy, ghostRef, startDrag, wasDragging };
}
