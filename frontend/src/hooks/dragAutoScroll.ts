import { findColumnElementAtPoint } from './taskDrag/geometry';

const EDGE_SIZE = 80;
const MAX_SPEED = 720; // CSS pixels per second, independent of pointer event frequency.

interface DragAutoScrollOptions {
  getPointer: () => { clientX: number; clientY: number };
  scrollTasks?: boolean;
  onScroll: () => void;
}

function edgeSpeed(position: number, start: number, end: number): number {
  const margin = Math.min(EDGE_SIZE, (end - start) / 2);
  if (margin <= 0) return 0;
  const proximity = position < start + margin
    ? -Math.min(1, (start + margin - position) / margin)
    : position > end - margin
      ? Math.min(1, (position - end + margin) / margin)
      : 0;
  return Math.sign(proximity) * proximity ** 2 * MAX_SPEED;
}

/** Keeps scrolling under a stationary drag pointer; returns the session cleanup. */
export function startDragAutoScroll({ getPointer, scrollTasks = false, onScroll }: DragAutoScrollOptions) {
  const board = document.querySelector<HTMLElement>('.tracks-scroller');
  if (!board) return () => {};
  let previousTime = performance.now();
  let frame: number;
  let active = true;

  const tick = (time: number) => {
    if (!active) return;
    // Avoid a jump after a suspended/background frame.
    const seconds = Math.max(0, Math.min(32, time - previousTime)) / 1000;
    previousTime = time;
    const { clientX, clientY } = getPointer();
    const rect = board.getBoundingClientRect();
    const previousLeft = board.scrollLeft;
    board.scrollLeft += edgeSpeed(clientX, Math.max(0, rect.left), Math.min(window.innerWidth, rect.right)) * seconds;
    let scrolled = board.scrollLeft !== previousLeft;

    if (scrollTasks) {
      // Resolve again after horizontal scrolling: the column under the pointer may change.
      const column = findColumnElementAtPoint(clientX, clientY);
      const list = column?.querySelector<HTMLElement>('.task-scroller');
      if (list && list.scrollHeight > list.clientHeight) {
        const listRect = list.getBoundingClientRect();
        const previousTop = list.scrollTop;
        list.scrollTop += edgeSpeed(clientY, Math.max(0, listRect.top), Math.min(window.innerHeight, listRect.bottom)) * seconds;
        scrolled ||= list.scrollTop !== previousTop;
      }
    }

    if (scrolled) onScroll();
    if (active) frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  return () => {
    active = false;
    cancelAnimationFrame(frame);
  };
}
