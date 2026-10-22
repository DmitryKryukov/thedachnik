import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';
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
const MAX_ROTATE_DEG = 10;
const ROTATE_SCALE = 0.03;
const AUTO_SCROLL_MARGIN = 60;
const AUTO_SCROLL_SPEED = 14;

function getNaturalRect(card: HTMLElement) {
  const rect = card.getBoundingClientRect();
  const transform = window.getComputedStyle(card).transform;
  let scale = 1;
  if (transform && transform !== 'none' && transform.startsWith('matrix')) {
    const values = transform.slice(transform.indexOf('(') + 1, -1).split(',');
    const first = parseFloat(values[0]);
    if (!Number.isNaN(first)) scale = first;
  }
  if (scale === 1) return rect;
  const width = rect.width / scale;
  const height = rect.height / scale;
  const left = rect.left + rect.width / 2 - width / 2;
  const top = rect.top + rect.height / 2 - height / 2;
  return { width, height, left, top };
}

function rotationAngle(dx: number): number {
  const angle = -dx * ROTATE_SCALE;
  return Math.max(-MAX_ROTATE_DEG, Math.min(MAX_ROTATE_DEG, angle));
}

// Стопка шифт-слияния и панелька «Объединить с» рендерятся порталами
// в body — вне transform-предка: гост при драге получает rotate, а
// Chrome не включает backdrop-сэмпл страницы внутри transform-предка,
// поэтому блюр панельки «выключается». Обёртка стопки копирует бокс
// госта и его rotate — сборка (гост + цель) вращается как одна вокруг
// того же центра. Панелька живёт в неповёрнутом родителе: её позиция
// вычисляется геометрией повёрнутой сборки, а rotate висит на самой
// панели — transform на самом элементе блюр не ломает, ломает
// transform на предке.
export function syncMergeGhost(
  ghost: HTMLElement,
  mergeGhost: HTMLElement | null,
  mergeLabel: HTMLElement | null,
) {
  if (!mergeGhost) return;
  mergeGhost.style.left = ghost.style.left;
  mergeGhost.style.top = ghost.style.top;
  mergeGhost.style.transform = ghost.style.transform;
  if (!mergeLabel) return;
  const match = /rotate\((-?[\d.]+)deg\)/.exec(ghost.style.transform);
  const angle = match ? (Number(match[1]) * Math.PI) / 180 : 0;
  // Расстояние от центра бокса госта до центра панели: половина высоты
  // госта + гэп 4px + половина высоты панели.
  const distance = ghost.offsetHeight / 2 + 4 + mergeLabel.offsetHeight / 2;
  // Вектор (0, distance), повёрнутый на angle: (-d·sin, d·cos).
  const labelLeft =
    parseFloat(ghost.style.left) +
    ghost.offsetWidth / 2 -
    distance * Math.sin(angle) -
    mergeLabel.offsetWidth / 2;
  const labelTop =
    parseFloat(ghost.style.top) +
    ghost.offsetHeight / 2 +
    distance * Math.cos(angle) -
    mergeLabel.offsetHeight / 2;
  mergeLabel.style.left = `${labelLeft}px`;
  mergeLabel.style.top = `${labelTop}px`;
  mergeLabel.style.transform = ghost.style.transform;
  // Карточка цели висит под панелькой: гэп 4px под боксом госта,
  // панелька, гэп 4px — сборка «гост — панелька — цель» без наложений.
  // Высота панельки измеряется, а не зашита (CSS держит тот же расчёт
  // как фолбэк: calc(100% + 30px) = 4 + 22 + 4).
  const card = mergeGhost.firstElementChild as HTMLElement | null;
  if (card) {
    card.style.top = `${ghost.offsetHeight + 4 + mergeLabel.offsetHeight + 4}px`;
  }
}

function autoScrollTrack(y: number): void {
  const trackElements = document.querySelectorAll<HTMLElement>('[data-track-id]');
  for (const el of trackElements) {
    const scrollerEl = el.querySelector<HTMLElement>('.task-scroller');
    if (!scrollerEl) continue;
    if (scrollerEl.scrollHeight <= scrollerEl.clientHeight) continue;
    const rect = scrollerEl.getBoundingClientRect();
    if (y >= rect.top && y <= rect.bottom) {
      if (y < rect.top + AUTO_SCROLL_MARGIN) {
        scrollerEl.scrollTop -= AUTO_SCROLL_SPEED;
      } else if (y > rect.bottom - AUTO_SCROLL_MARGIN) {
        scrollerEl.scrollTop += AUTO_SCROLL_SPEED;
      }
    }
  }
}

function findTrackElementAtPoint(x: number, y: number): HTMLElement | null {
  const elements = document.querySelectorAll<HTMLElement>('[data-track-id]');
  let best: HTMLElement | null = null;
  let bestDistance = Infinity;
  for (const el of elements) {
    const rect = el.getBoundingClientRect();
    if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
      return el;
    }
    const dx = Math.abs(x - (rect.left + rect.width / 2));
    if (dx < bestDistance) {
      bestDistance = dx;
      best = el;
    }
  }
  return best;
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

interface DropTarget {
  taskId: string;
  isEnd: boolean;
}

interface DuplicateDrop {
  index: number;
  target: DropTarget | null;
}

function findDuplicateDrop(
  trackElement: HTMLElement,
  y: number,
): DuplicateDrop {
  const cards = Array.from(
    trackElement.querySelectorAll<HTMLElement>('[data-task-id]'),
  ).sort(
    (a, b) =>
      a.getBoundingClientRect().top - b.getBoundingClientRect().top,
  );

  let index = 0;
  for (const card of cards) {
    const rect = card.getBoundingClientRect();
    if (y > rect.top + rect.height / 2) {
      index += 1;
    }
  }

  if (cards.length === 0) return { index: 0, target: null };
  if (index >= cards.length) {
    return {
      index,
      target: {
        taskId: cards[cards.length - 1].dataset.taskId as string,
        isEnd: true,
      },
    };
  }
  return {
    index,
    target: { taskId: cards[index].dataset.taskId as string, isEnd: false },
  };
}

function findDropTarget(
  trackElement: HTMLElement,
  y: number,
  draggedTaskId: string,
): DropTarget | null {
  const cards = Array.from(
    trackElement.querySelectorAll<HTMLElement>('[data-task-id]'),
  )
    .filter((card) => card.dataset.taskId !== draggedTaskId)
    .sort(
      (a, b) =>
        a.getBoundingClientRect().top - b.getBoundingClientRect().top,
    );

  let index = 0;
  for (const card of cards) {
    const rect = card.getBoundingClientRect();
    if (y > rect.top + rect.height / 2) {
      index += 1;
    }
  }

  const draggedEl = trackElement.querySelector(
    `[data-task-id="${draggedTaskId}"]`,
  );
  if (draggedEl) {
    const draggedTop = draggedEl.getBoundingClientRect().top;
    let originalIndex = 0;
    for (const card of cards) {
      if (card.getBoundingClientRect().top < draggedTop) {
        originalIndex += 1;
      }
    }
    if (index === originalIndex) return null;
  }

  if (cards.length === 0) return null;
  if (index >= cards.length) {
    return {
      taskId: cards[cards.length - 1].dataset.taskId as string,
      isEnd: true,
    };
  }
  return { taskId: cards[index].dataset.taskId as string, isEnd: false };
}

// Половина гэпа между карточками (.task-wrapper, gap 4px): зоны карточек
// расширяются на 2px в каждую сторону и стыкуются без мёртвых точек —
// проход через гэп не роняет цель и не мигает подменой.
const MERGE_TARGET_TOLERANCE_PX = 2;

// Задача под курсором для шифт-слияния: карточка, чей rect содержит y
// (с допуском на гэп между карточками). Если курсор не на карточке
// (пустое место) — цели нет, бросок с шифтом ведёт себя как обычный
// перенос. Наведение на саму себя возвращает id драгаемой карточки —
// в TaskManager это различимое состояние «стопка скрыта»: саму на себя
// не объединяют (гвард в handleMergeTasks), а состояние подмены
// сбрасывается — следующее наведение на любую задачу снова играет приезд.
function findMergeTarget(
  trackElement: HTMLElement,
  y: number,
): string | null {
  const cards = trackElement.querySelectorAll<HTMLElement>('[data-task-id]');
  for (const card of cards) {
    const rect = card.getBoundingClientRect();
    if (
      y >= rect.top - MERGE_TARGET_TOLERANCE_PX &&
      y <= rect.bottom + MERGE_TARGET_TOLERANCE_PX
    ) {
      return card.dataset.taskId as string;
    }
  }
  return null;
}

interface UseTaskDragOptions {
  onMoveTask: (taskId: string, trackId: string, index?: number) => void;
  onDuplicateTask: (task: ITask, trackId: string, index: number) => void;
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
}

export function useTaskDrag({
  onMoveTask,
  onDuplicateTask,
  onDragStart,
  allowAltDuplicate = true,
  allowShiftMerge = true,
  onMergeTasks,
  mergeGhostRef,
  mergeLabelRef,
}: UseTaskDragOptions) {
  const [drag, setDrag] = useState<DragInfo | null>(null);
  const [targetTrackId, setTargetTrackId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const [mergeTargetId, setMergeTargetId] = useState<string | null>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const lastDragEndRef = useRef(0);

  const startDrag = useCallback(
    (event: ReactPointerEvent<HTMLElement>, task: ITask, element?: HTMLElement) => {
      if (event.button !== 0) return;
      const target = event.target as HTMLElement;
      if (target.closest('button, input')) return;
      const card = element ?? (target.closest('.task') as HTMLElement | null);
      if (!card) return;

      const rect = getNaturalRect(card);
      const startX = event.clientX;
      const startY = event.clientY;
      let moved = false;

      const finish = () => {
        document.removeEventListener('pointermove', handleMove);
        document.removeEventListener('pointerup', handleUp);
        document.removeEventListener('pointercancel', handleCancel);
        document.removeEventListener('keydown', handleKeyDown);
        document.body.classList.remove('is-dragging');
        document.body.classList.remove('is-alt-copy');
        cleanupRef.current = null;
      };

      const reset = () => {
        setDrag(null);
        setTargetTrackId(null);
        setDropTarget(null);
        setMergeTargetId(null);
      };

      const handleMove = (e: PointerEvent) => {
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
          });
          onDragStart?.();
          return;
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
        const altActive = allowAltDuplicate && e.altKey;
        document.body.classList.toggle('is-alt-copy', altActive);
        const shiftActive = allowShiftMerge && e.shiftKey;
        const nextTrackId =
          findTrackElementAtPoint(e.clientX, e.clientY)?.dataset.trackId ?? null;
        autoScrollTrack(e.clientY);
        setTargetTrackId((prev) => (prev === nextTrackId ? prev : nextTrackId));
        if (nextTrackId) {
          const trackElement = findTrackElementAtPoint(e.clientX, e.clientY);
          if (trackElement) {
            if (shiftActive) {
              // Режим слияния: задачи не сдвигаются (дроп-зазор скрыт),
              // вместо этого запоминается задача под курсором — она
              // появляется стопкой под гостом.
              setDropTarget(null);
              const nextMergeTargetId = findMergeTarget(
                trackElement,
                e.clientY,
              );
              setMergeTargetId((prev) =>
                prev === nextMergeTargetId ? prev : nextMergeTargetId,
              );
            } else {
              setMergeTargetId((prev) => (prev === null ? prev : null));
              setDropTarget(
                altActive
                  ? findDuplicateDrop(trackElement, e.clientY).target
                  : findDropTarget(trackElement, e.clientY, task.id),
              );
            }
          }
        } else {
          setDropTarget(null);
          setMergeTargetId((prev) => (prev === null ? prev : null));
        }
      };

      const handleUp = (e: PointerEvent) => {
        finish();
        if (moved) {
          lastDragEndRef.current = Date.now();
          const trackElement = findTrackElementAtPoint(e.clientX, e.clientY);
          const trackId = trackElement?.dataset.trackId;
          if (trackElement && trackId) {
            // Шифт-слияние проверяется первым: цель пересчитывается
            // заново по геометрии броска (замыкание слушателей держит
            // стейт на момент старта драга — стейт читать нельзя).
            if (allowShiftMerge && e.shiftKey) {
              const mergedTargetId = findMergeTarget(
                trackElement,
                e.clientY,
              );
              if (mergedTargetId) {
                onMergeTasks?.(task, mergedTargetId);
              } else {
                // Бросок с шифтом мимо задачи — обычный перенос.
                const index = findDropIndex(trackElement, e.clientY, task.id);
                onMoveTask(task.id, trackId, index);
              }
            } else if (allowAltDuplicate && e.altKey) {
              const index = findDuplicateDrop(
                trackElement,
                e.clientY,
              ).index;
              onDuplicateTask(task, trackId, index);
            } else {
              const index = findDropIndex(trackElement, e.clientY, task.id);
              onMoveTask(task.id, trackId, index);
            }
          }
        }
        reset();
      };

      const handleCancel = () => {
        finish();
        reset();
      };

      // Esc во время перетягивания отменяет перенос: задача остаётся там,
      // где была, точка undo/redo не создаётся. Метка lastDragEndRef гасит
      // последующий клик по карточке, чтобы он не открыл модалку задачи.
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        lastDragEndRef.current = Date.now();
        handleCancel();
      };

      document.addEventListener('pointermove', handleMove);
      document.addEventListener('pointerup', handleUp);
      document.addEventListener('pointercancel', handleCancel);
      document.addEventListener('keydown', handleKeyDown);
      cleanupRef.current = finish;
    },
    [
      onMoveTask,
      onDuplicateTask,
      onMergeTasks,
      onDragStart,
      allowAltDuplicate,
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
    dropTarget,
    mergeTargetId,
    ghostRef,
    startDrag,
    wasDragging,
  };
}
