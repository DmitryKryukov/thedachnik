import { useLayoutEffect, useRef, useState } from 'react';

type AnchorSide = 'top' | 'bottom' | 'left' | 'right';
type AnchorAlign = 'start' | 'end';

export interface AnchorRect {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

interface SmartAnchorPlacement {
  side: AnchorSide;
  align: AnchorAlign;
}

const VIEWPORT_MARGIN = 8;

interface UseSmartAnchorOptions {
  /**
   * Якорь, к которому привязываемся (обычно getBoundingClientRect()
   * триггера или точки курсора). Меняется при открытии меню.
   */
  anchor: AnchorRect;
  /** Предпочтительное расположение. */
  placement: SmartAnchorPlacement;
  /** Зазор между якорем и меню в px. */
  offset?: number;
  /** A wrapper around a separately scrollable surface may keep its bridge visible. */
  constrainSize?: boolean;
}

interface UseSmartAnchorReturn {
  /** ref на сам попап — по нему измеряем ширину/высоту. */
  targetRef: React.RefObject<HTMLDivElement>;
  /** Готово к позиционированию (размеры измерены). */
  ready: boolean;
  /** Итоговые fixed-координаты. */
  style: { left: number; top: number } | null;
  /** Сторона, которую реально выбрали (после флипов). */
  side: AnchorSide;
}

function fits(
  left: number,
  top: number,
  width: number,
  height: number,
  viewportWidth: number,
  viewportHeight: number,
) {
  return (
    left >= VIEWPORT_MARGIN &&
    left + width <= viewportWidth - VIEWPORT_MARGIN &&
    top >= VIEWPORT_MARGIN &&
    top + height <= viewportHeight - VIEWPORT_MARGIN
  );
}

function clamp(
  left: number,
  top: number,
  width: number,
  height: number,
  viewportWidth: number,
  viewportHeight: number,
) {
  const maxLeft = Math.max(VIEWPORT_MARGIN, viewportWidth - width - VIEWPORT_MARGIN);
  const maxTop = Math.max(VIEWPORT_MARGIN, viewportHeight - height - VIEWPORT_MARGIN);
  return {
    left: Math.min(Math.max(left, VIEWPORT_MARGIN), maxLeft),
    top: Math.min(Math.max(top, VIEWPORT_MARGIN), maxTop),
  };
}

function positionFor(
  side: AnchorSide,
  align: AnchorAlign,
  anchor: AnchorRect,
  width: number,
  height: number,
  offset: number,
) {
  let left = 0;
  let top = 0;

  if (side === 'bottom') {
    top = anchor.bottom + offset;
    left = align === 'start' ? anchor.left : anchor.right - width;
  } else if (side === 'top') {
    top = anchor.top - height - offset;
    left = align === 'start' ? anchor.left : anchor.right - width;
  } else if (side === 'right') {
    left = anchor.right + offset;
    top = align === 'start' ? anchor.top : anchor.bottom - height;
  } else {
    left = anchor.left - width - offset;
    top = align === 'start' ? anchor.top : anchor.bottom - height;
  }

  return { left, top };
}

/**
 * Умный анкоринг попапа: подбирает сторону так, чтобы меню целиком
 * помещалось во вьюпорт. Сначала пробуем предпочтительное расположение,
 * затем переворачиваем по горизонтали/вертикали, в крайнем случае
 * прижимаем к краю с отступом VIEWPORT_MARGIN.
 */
export function useSmartAnchor({
  anchor,
  placement,
  offset = 6,
  constrainSize = true,
}: UseSmartAnchorOptions): UseSmartAnchorReturn {
  const targetRef = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<{ left: number; top: number } | null>(null);
  const [side, setSide] = useState<AnchorSide>(placement.side);
  const lastRef = useRef<{ left: number; top: number; side: AnchorSide } | null>(
    null,
  );

  useLayoutEffect(() => {
    const el = targetRef.current;
    if (!el) return;
    // Shared sizing also covers task, user and notification popups. The
    // stylesheet constrains the surface before the geometry is measured.
    el.dataset.smartPopup = constrainSize ? 'surface' : 'wrapper';

    const apply = (left: number, top: number, chosenSide: AnchorSide) => {
      const last = lastRef.current;
      if (last && last.left === left && last.top === top && last.side === chosenSide)
        return;
      lastRef.current = { left, top, side: chosenSide };
      setStyle({ left, top });
      setSide(chosenSide);
    };

    const measure = () => {
      const width = el.offsetWidth;
      const height = el.offsetHeight;
      if (width === 0 || height === 0) return;

      const viewportWidth = document.documentElement.clientWidth;
      const viewportHeight = document.documentElement.clientHeight;

      const preferred = positionFor(
        placement.side,
        placement.align,
        anchor,
        width,
        height,
        offset,
      );
      if (
        fits(
          preferred.left,
          preferred.top,
          width,
          height,
          viewportWidth,
          viewportHeight,
        )
      ) {
        apply(preferred.left, preferred.top, placement.side);
        return;
      }

      const flipHorizontal: AnchorSide =
        placement.side === 'left' ? 'right' : 'left';
      const flipVertical: AnchorSide =
        placement.side === 'bottom' ? 'top' : 'bottom';

      const flipped = positionFor(
        flipHorizontal,
        placement.align,
        anchor,
        width,
        height,
        offset,
      );
      if (
        fits(
          flipped.left,
          flipped.top,
          width,
          height,
          viewportWidth,
          viewportHeight,
        )
      ) {
        apply(flipped.left, flipped.top, flipHorizontal);
        return;
      }

      // Горизонтальная раскладка (right/left — контекстные и каскадные меню):
      // если предпочтительная сторона не влезла, остаёмся на перевёрнутой
      // (боковой) стороне и прижимаем к краю, а не падаем на вертикальный
      // флип, который поставил бы флайаут поверх базового меню.
      if (placement.side === 'right' || placement.side === 'left') {
        const clamped = clamp(
          flipped.left,
          flipped.top,
          width,
          height,
          viewportWidth,
          viewportHeight,
        );
        apply(clamped.left, clamped.top, flipHorizontal);
        return;
      }

      const vertical = positionFor(
        flipVertical,
        placement.align,
        anchor,
        width,
        height,
        offset,
      );
      if (
        fits(
          vertical.left,
          vertical.top,
          width,
          height,
          viewportWidth,
          viewportHeight,
        )
      ) {
        apply(vertical.left, vertical.top, flipVertical);
        return;
      }

      const clamped = clamp(
        preferred.left,
        preferred.top,
        width,
        height,
        viewportWidth,
        viewportHeight,
      );
      apply(clamped.left, clamped.top, placement.side);
    };

    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [anchor, placement, offset, constrainSize]);

  return {
    targetRef,
    ready: style !== null,
    style,
    side,
  };
}
