import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ITask } from '../types/task';
import type { TaskPosition } from '../domain/board/types';
import { getNaturalRect, rotationAngle, findDropElementAtPoint, findDropPosition,
  findDuplicateDrop, findDropTarget, findMergeTarget, type DropTarget } from './taskDrag/geometry';
import { syncMergeGhost } from './taskDrag/ghostGeometry';
import { startDragAutoScroll } from './dragAutoScroll';
export { syncMergeGhost } from './taskDrag/ghostGeometry';

interface DragInfo {
  task: ITask;
  width: number;
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
  /** Секция-источник инстанса в альтернативном разрезе (для тинта госта). */
  sourceSectionKey: string | null;
  /** Драг из панели скоупа: гост инвертируется (тёмная подложка панели). */
  inverted?: boolean;
}

const DRAG_THRESHOLD_PX = 6;
const CLICK_SUPPRESS_MS = 200;

interface UseTaskDragOptions {
  onMoveTask: (taskId: string, trackId: string, position?: TaskPosition) => void;
  onDuplicateTask: (task: ITask, trackId: string, position?: TaskPosition) => void;
  // Драг в альтернативном разрезе: бросок меняет поле разреза, trackId
  // не трогается (sourceSectionKey — секция, из которой драгали инстанс;
  // null — драг без привязки к секции).
  onCutMove?: (
    task: ITask,
    sourceSectionKey: string | null,
    targetSectionKey: string,
    position?: TaskPosition,
  ) => void;
  onCutDuplicate?: (
    task: ITask,
    sourceSectionKey: string | null,
    targetSectionKey: string,
    position?: TaskPosition,
  ) => void;
  // Команд-добавление в разрезе (по исполнителям и тегам): раздвоение без
  // копии — к полю задачи добавляется значение секции под курсором.
  // Выключается свитчем «Добавлять с зажатым командом» в настройках
  // и активен только в разрезах, где поле многозначное.
  onCutAddValue?: (task: ITask, targetSectionKey: string) => void;
  allowCmdAdd?: boolean;
  onDragStart?: () => void;
  // Дублирование с зажатым альтом: выключается свитчем
  // «Дублировать с зажатым альтом» в настройках — тогда альт-драг
  // переносит задачу как обычный драг.
  allowAltDuplicate?: boolean;
  // Объединение с зажатым шифтом: выключается свитчем
  // «Объединять с зажатым шифтом» в настройках — тогда шифт-драг
  // переносит задачу как обычный драг.
  allowShiftMerge?: boolean;
  // Бросок драгаемой задачи на задачу-цель с зажатым шифтом:
  // цель поглощает драгаемую (заголовки через « / », описания через «———»).
  onMergeTasks?: (dragged: ITask, targetTaskId: string) => void;
  // Порталы стопки шифт-слияния: обёртка-бокс (копия бокса госта, с его
  // rotate) и панелька «Объединить с» (неповёрнутый родитель — иначе
  // Chrome не включает backdrop-сэмпл страницы и блюр «выключается»).
  // Позиция/rotate синхронизируются с гостом в handleMove.
  mergeGhostRef?: RefObject<HTMLDivElement | null>;
  mergeLabelRef?: RefObject<HTMLDivElement | null>;
  // Бросок прямо на «пузырь» скоупа (плюс к обычному переносу): пузырь
  // «проглатывает» задачу с дрожью счётчика.
  onDropOnScopeBubble?: (task: ITask) => void;
}

// Секция-источник инстанса: дубли дают несколько [data-task-id] в DOM,
// поэтому целеуказание драга в альтернативном разрезе привязывается к
// секции-источнику, а не к запросу по id.
export interface DragSourceSection {
  sectionKey: string;
  /** Источник — панель скоупа: гост рендерится в инверсии. */
  inverted?: boolean;
}

export function useTaskDrag({
  onMoveTask,
  onDuplicateTask,
  onCutMove,
  onCutDuplicate,
  onCutAddValue,
  onDragStart,
  allowAltDuplicate = true,
  allowCmdAdd = true,
  allowShiftMerge = true,
  onMergeTasks,
  mergeGhostRef,
  mergeLabelRef,
  onDropOnScopeBubble,
}: UseTaskDragOptions) {
  const [drag, setDrag] = useState<DragInfo | null>(null);
  const [targetTrackId, setTargetTrackId] = useState<string | null>(null);
  const [targetSectionId, setTargetSectionId] = useState<string | null>(null);
  // Курсор драга — живая позиция для магнита «пузыря» скоупа.
  const pointerRef = useRef({ x: 0, y: 0 });
  const [targetIsScopeBubble, setTargetIsScopeBubble] = useState(false);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState<string | null>(null);
  const [cmdAddSectionId, setCmdAddSectionId] = useState<string | null>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const lastDragEndRef = useRef(0);

  const startDrag = useCallback(
    (
      event: ReactPointerEvent<HTMLElement>,
      task: ITask,
      element?: HTMLElement,
      source?: DragSourceSection,
    ) => {
      if (event.button !== 0) return;
      const target = event.target as HTMLElement;
      if (target.closest('button, input')) return;
      const card = element ?? (target.closest('.task') as HTMLElement | null);
      if (!card) return;

      const rect = getNaturalRect(card);
      const startX = event.clientX;
      const startY = event.clientY;
      let moved = false;
      let pointer = { clientX: startX, clientY: startY };
      let modifiers = { altKey: event.altKey, shiftKey: event.shiftKey, metaKey: event.metaKey };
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
        setTargetTrackId(null);
        setTargetSectionId(null);
        setTargetIsScopeBubble(false);
        setDropTarget(null);
        setMergeTargetId(null);
        setCmdAddSectionId(null);
      };

      const handleMove = (e: PointerEvent) => {
        pointer = { clientX: e.clientX, clientY: e.clientY };
        pointerRef.current = { x: e.clientX, y: e.clientY };
        modifiers = { altKey: e.altKey, shiftKey: e.shiftKey, metaKey: e.metaKey };
        if (!moved) {
          if (Math.hypot(e.clientX - startX, e.clientY - startY) < DRAG_THRESHOLD_PX) {
            return;
          }
          moved = true;
          document.body.classList.add('is-dragging');
          document.body.classList.toggle('is-alt-copy', allowAltDuplicate && event.altKey);
          setDrag({
            task,
            width: rect.width,
            x: e.clientX,
            y: e.clientY,
            offsetX: startX - rect.left,
            offsetY: startY - rect.top,
            sourceSectionKey: source?.sectionKey ?? null,
            inverted: source?.inverted ?? false,
          });
          onDragStart?.();
          stopAutoScroll = startDragAutoScroll({
            getPointer: () => pointer,
            scrollTasks: true,
            onScroll: () => updateTarget(modifiers),
          });
        }
        if (ghostRef.current) {
          ghostRef.current.style.left = `${e.clientX - (startX - rect.left)}px`;
          ghostRef.current.style.top = `${e.clientY - (startY - rect.top)}px`;
          ghostRef.current.style.transform = `rotate(${rotationAngle(
            e.clientX - startX,
          )}deg)`;
          syncMergeGhost(
            ghostRef.current,
            mergeGhostRef?.current ?? null,
            mergeLabelRef?.current ?? null,
          );
        }
        updateTarget(e);
      };

      // Keyboard events reuse the last pointer location: mode changes must
      // update hints even when the pointer is stationary.
      const updateTarget = (e: Pick<PointerEvent, 'altKey' | 'shiftKey' | 'metaKey'>) => {
        const { clientX, clientY } = pointer;
        const altActive = allowAltDuplicate && e.altKey;
        document.body.classList.toggle('is-alt-copy', altActive);
        const shiftActive = allowShiftMerge && e.shiftKey;
        const columnElement = findDropElementAtPoint(clientX, clientY);
        const nextTrackId = columnElement?.dataset.trackId ?? null;
        const nextSectionId = columnElement?.dataset.sectionId ?? null;
        const nextBubble = columnElement?.hasAttribute('data-scope-bubble') ?? false;
        setTargetIsScopeBubble((prev) => (prev === nextBubble ? prev : nextBubble));
        setTargetTrackId((prev) => (prev === nextTrackId ? prev : nextTrackId));
        setTargetSectionId((prev) => (prev === nextSectionId ? prev : nextSectionId));
        if (columnElement) {
          if (shiftActive) {
            // Режим слияния: задачи не сдвигаются (дроп-зазор скрыт),
            // вместо этого запоминается задача под курсором — она
            // появляется стопкой под гостом.
            setDropTarget(null);
            setCmdAddSectionId((prev) => (prev === null ? prev : null));
            const nextMergeTargetId = findMergeTarget(
              columnElement,
              clientY,
            );
            setMergeTargetId((prev) =>
              prev === nextMergeTargetId ? prev : nextMergeTargetId,
            );
          } else if (allowCmdAdd && e.metaKey) {
            // Команд-режим в разрезе: раздвоение без копии — задачи не
            // сдвигаются, вместо этого запоминается секция под курсором
            // (пилюля «Добавить …» показывается под гостом; над
            // секцией «Без …» пилюлю прячет TaskManager). Приоритет
            // модификаторов: шифт-слияние проверяется выше — команд
            // активен только без шифта.
            setDropTarget(null);
            setMergeTargetId((prev) => (prev === null ? prev : null));
            setCmdAddSectionId((prev) => (prev === nextSectionId ? prev : nextSectionId));
          } else {
            setMergeTargetId((prev) => (prev === null ? prev : null));
            setCmdAddSectionId((prev) => (prev === null ? prev : null));
            // Честный гэп в разрезе: если карточка драгаемой задачи уже
            // есть в целевой секции (дубль), обычный перенос только
            // удалит значение источника без вставки — зазор скрыт.
            // Альт-дубль копию вставляет всегда — гэп честный и там.
            const hasDuplicate =
              nextSectionId !== null && nextSectionId !== source?.sectionKey &&
              Array.from(columnElement.querySelectorAll<HTMLElement>('[data-task-id]')).some((card) => card.dataset.taskId === task.id);
            setDropTarget(
              !altActive && hasDuplicate
                ? null
                : altActive
                  ? findDuplicateDrop(columnElement, clientY).target
                  : findDropTarget(columnElement, clientY, task.id),
            );
          }
        } else {
          setDropTarget(null);
          setMergeTargetId((prev) => (prev === null ? prev : null));
          setCmdAddSectionId((prev) => (prev === null ? prev : null));
        }
      };

      const handleUp = (e: PointerEvent) => {
        finish();
        if (moved) {
          lastDragEndRef.current = Date.now();
          const columnElement = findDropElementAtPoint(e.clientX, e.clientY);
          const sectionKey = columnElement?.dataset.sectionId;
          const trackId = columnElement?.dataset.trackId;
          const sourceSectionKey = source?.sectionKey ?? null;
          if (columnElement && sectionKey) {
            // Бросок на секцию альтернативного разреза. Шифт-слияние
            // проверяется первым: цель пересчитывается заново по
            // геометрии броска (замыкание слушателей держит стейт на
            // момент старта драга — стейт читать нельзя).
            if (allowShiftMerge && e.shiftKey) {
              const mergedTargetId = findMergeTarget(
                columnElement,
                e.clientY,
              );
              if (mergedTargetId) {
                onMergeTasks?.(task, mergedTargetId);
              } else {
                // Бросок с шифтом мимо задачи — обычная смена значения.
                const index = findDropPosition(columnElement, e.clientY, task.id);
                if (sectionKey !== sourceSectionKey || findDropTarget(columnElement, e.clientY, task.id)) {
                  onCutMove?.(task, sourceSectionKey, sectionKey, index);
                }
              }
            } else if (allowCmdAdd && e.metaKey) {
              // Команд-добавление: раздвоение без копии — к полю задачи
              // добавляется значение целевой секции, физического
              // переупорядочивания нет. Дроп на «Без …» и значение,
              // которое уже есть, — no-op (гвард в обработчике).
              onCutAddValue?.(task, sectionKey);
            } else if (allowAltDuplicate && e.altKey) {
              const index = findDropPosition(columnElement, e.clientY);
              onCutDuplicate?.(task, sourceSectionKey, sectionKey, index);
            } else {
              const index = findDropPosition(columnElement, e.clientY, task.id);
              if (sectionKey !== sourceSectionKey || findDropTarget(columnElement, e.clientY, task.id)) {
                if (columnElement.hasAttribute('data-scope-bubble')) onDropOnScopeBubble?.(task);
                onCutMove?.(task, sourceSectionKey, sectionKey, index);
              }
            }
          } else if (columnElement && trackId) {
            // Шифт-слияние проверяется первым: цель пересчитывается
            // заново по геометрии броска (замыкание слушателей держит
            // стейт на момент старта драга — стейт читать нельзя).
            if (allowShiftMerge && e.shiftKey) {
              const mergedTargetId = findMergeTarget(
                columnElement,
                e.clientY,
              );
              if (mergedTargetId) {
                onMergeTasks?.(task, mergedTargetId);
              } else {
                // Бросок с шифтом мимо задачи — обычный перенос.
                const position = findDropPosition(columnElement, e.clientY, task.id);
                if (trackId !== task.trackId || findDropTarget(columnElement, e.clientY, task.id)) onMoveTask(task.id, trackId, position);
              }
            } else if (allowAltDuplicate && e.altKey) {
              const index = findDropPosition(columnElement, e.clientY);
              onDuplicateTask(task, trackId, index);
            } else {
              const position = findDropPosition(columnElement, e.clientY, task.id);
              if (trackId !== task.trackId || findDropTarget(columnElement, e.clientY, task.id)) onMoveTask(task.id, trackId, position);
            }
          }
        }
        reset();
      };

      const handleCancel = () => {
        finish();
        reset();
      };

      const handleModifiers = (e: KeyboardEvent) => {
        modifiers = { altKey: e.altKey, shiftKey: e.shiftKey, metaKey: e.metaKey };
        if (moved && ['Meta', 'Shift', 'Alt', 'Control'].includes(e.key)) updateTarget(e);
      };

      // Esc во время перетягивания отменяет перенос: задача остаётся там,
      // где была, точка undo/redo не создаётся. Метка lastDragEndRef гасит
      // последующий клик по карточке, чтобы он не открыл модалку задачи.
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
    [
      onMoveTask,
      onDuplicateTask,
      onCutMove,
      onCutDuplicate,
      onCutAddValue,
      onMergeTasks,
      onDragStart,
      allowAltDuplicate,
      allowCmdAdd,
      allowShiftMerge,
      mergeGhostRef,
      mergeLabelRef,
    ],
  );

  useEffect(() => () => cleanupRef.current?.(), []);

  const wasDragging = useCallback(
    () => Date.now() - lastDragEndRef.current < CLICK_SUPPRESS_MS,
    [],
  );

  return {
    drag,
    targetTrackId,
    targetSectionId,
    targetIsScopeBubble,
    pointerRef,
    dropTarget,
    mergeTargetId,
    cmdAddSectionId,
    ghostRef,
    startDrag,
    wasDragging,
  };
}
