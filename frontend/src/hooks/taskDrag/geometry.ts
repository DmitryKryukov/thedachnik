import type { TaskDropPosition } from '../../domain/board/types';

const MAX_ROTATE_DEG = 10;

const ROTATE_SCALE = 0.03;


export function getNaturalRect(card: HTMLElement) {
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


export function rotationAngle(dx: number): number {
  const angle = -dx * ROTATE_SCALE;
  return Math.max(-MAX_ROTATE_DEG, Math.min(MAX_ROTATE_DEG, angle));
}


// Дроп-цель под курсором (эталон ноябрьской сборки). Зоны скоупа проверяются
// первыми: панель скоупа поглощает весь свой прямоугольник (над шапкой и
// футером панели цели нет — бросок в пустоту), «пузырь» и оверлеи — строго
// по своим рамкам; дальше — обычная колонка ленты.
export function findDropElementAtPoint(x: number, y: number): HTMLElement | null {
  const drawer = document.querySelector<HTMLElement>('[data-scope-drawer]');
  if (drawer) {
    const rect = drawer.getBoundingClientRect();
    if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) {
      return drawer.querySelector<HTMLElement>('[data-scope-drawer-body]');
    }
  }
  const bubble = document.querySelector<HTMLElement>('[data-scope-bubble]');
  if (bubble) {
    const rect = bubble.getBoundingClientRect();
    if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) return bubble;
  }
  for (const zone of Array.from(document.querySelectorAll<HTMLElement>('[data-scope-drop]'))) {
    const rect = zone.getBoundingClientRect();
    if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) return zone;
  }
  return findColumnElementAtPoint(x, y);
}

// Колонка ленты под курсором: трек (data-track-id) в разрезе «по трекам»
// или секция альтернативного разреза (data-section-id). Линия-сепаратор
// (data-separator-id) тоже колонка: у неё нет ни trackId, ни sectionId,
// поэтому дроп задач на линию честно даёт no-op, а не проваливается в
// ближайшую колонку. Если точка между колонками — ближайшая по горизонтали.
export function findColumnElementAtPoint(x: number, y: number): HTMLElement | null {
  const elements = document.querySelector('[data-board-columns]')?.querySelectorAll<HTMLElement>(
    '[data-track-id], [data-section-id], [data-separator-id]',
  ) ?? [];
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


export function findDropPosition(column: HTMLElement, y: number, exclude?: string): TaskDropPosition | undefined {
  const cards = Array.from(column.querySelectorAll<HTMLElement>('[data-task-id]'))
    .filter((card) => card.dataset.taskId !== exclude)
    .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
  const next = cards.find((card) => { const rect = card.getBoundingClientRect(); return y <= rect.top + rect.height / 2; });
  if (next) return { anchorTaskId: next.dataset.taskId!, side: 'before' };
  const last = cards[cards.length - 1];
  return last ? { anchorTaskId: last.dataset.taskId!, side: 'after' } : undefined;
}


export interface DropTarget {
  taskId: string;
  isEnd: boolean;
}


export interface DuplicateDrop {
  index: number;
  target: DropTarget | null;
}


export function findDuplicateDrop(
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


export function findDropTarget(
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

  const draggedEl = Array.from(trackElement.querySelectorAll<HTMLElement>('[data-task-id]'))
    .find((card) => card.dataset.taskId === draggedTaskId);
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
export function findMergeTarget(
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
