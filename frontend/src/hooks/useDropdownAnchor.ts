import { useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

export type DropdownSide = 'top' | 'bottom';

interface UseDropdownAnchorOptions {
  /** Открыт ли дропдаун (пересчитываем позицию только при открытом состоянии). */
  open: boolean;
  /** Якорь — обычно `getBoundingClientRect()` элемента-триггера/обретки. */
  anchorRef: RefObject<HTMLElement>;
  /** Зазор между триггером и дропдауном в px. */
  offset?: number;
}

interface UseDropdownAnchorReturn {
  /** ref на сам дропдаун — по нему измеряем высоту. */
  targetRef: React.RefObject<HTMLUListElement>;
  /** Сторона, которую реально выбрали (после флипа). */
  side: DropdownSide;
  /** Максимальная высота (px), если дропдаун не помещается целиком. */
  maxHeight: number | null;
}

const DEFAULT_OFFSET = 6;

/**
 * Ближайший «видимый» прямоугольник, за пределы которого дропдаун не должен
 * вылезать: пересечение рамок всех клипующих предков (overflow auto/scroll/
 * hidden), обрезанное вьюпортом.
 */
function getClipRect(el: Element) {
  let top = 0;
  let bottom = window.innerHeight;
  let node = el.parentElement;

  while (node && node !== document.documentElement) {
    const cs = getComputedStyle(node);
    const clips =
      /auto|scroll|hidden|clip/.test(cs.overflowY) ||
      /auto|scroll|hidden|clip/.test(cs.overflowX);
    if (clips) {
      const rect = node.getBoundingClientRect();
      top = Math.max(top, rect.top);
      bottom = Math.min(bottom, rect.bottom);
    }
    node = node.parentElement;
  }

  return { top, bottom };
}

/**
 * Умный анкоринг дропдауна, который остаётся `position: absolute` на триггере
 * (нужно внутри модалки — её `translate` ломает `position: fixed`, поэтому
 * `useSmartAnchor` здесь неприменим). Сначала пробуем предпочтительную сторону
 * (вниз), затем флипаем вверх, в крайнем случае зажимаем по высоте с
 * внутренним скроллом, чтобы меню целиком помещалось в видимую область.
 */
export function useDropdownAnchor({
  open,
  anchorRef,
  offset = DEFAULT_OFFSET,
}: UseDropdownAnchorOptions): UseDropdownAnchorReturn {
  const targetRef = useRef<HTMLUListElement>(null);
  const [side, setSide] = useState<DropdownSide>('bottom');
  const [maxHeight, setMaxHeight] = useState<number | null>(null);
  const lastRef = useRef<{ side: DropdownSide; maxHeight: number | null } | null>(
    null,
  );

  useLayoutEffect(() => {
    if (!open) {
      lastRef.current = null;
      setSide('bottom');
      setMaxHeight(null);
      return;
    }

    const anchor = anchorRef.current;
    const target = targetRef.current;
    if (!anchor || !target) return;

    const apply = (nextSide: DropdownSide, nextMaxHeight: number | null) => {
      const last = lastRef.current;
      if (last && last.side === nextSide && last.maxHeight === nextMaxHeight)
        return;
      lastRef.current = { side: nextSide, maxHeight: nextMaxHeight };
      setSide(nextSide);
      setMaxHeight(nextMaxHeight);
    };

    const measure = () => {
      const anchorRect = anchor.getBoundingClientRect();
      const height = target.scrollHeight;
      if (height === 0) return;

      const clip = getClipRect(anchor);
      const below = clip.bottom - anchorRect.bottom - offset;
      const above = anchorRect.top - offset - clip.top;

      if (below >= height) {
        apply('bottom', null);
      } else if (above >= height) {
        apply('top', null);
      } else if (below >= above) {
        apply('bottom', below);
      } else {
        apply('top', above);
      }
    };

    measure();
    window.addEventListener('resize', measure);
    document.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      document.removeEventListener('scroll', measure, true);
    };
  }, [open, anchorRef, offset]);

  return { targetRef, side, maxHeight };
}