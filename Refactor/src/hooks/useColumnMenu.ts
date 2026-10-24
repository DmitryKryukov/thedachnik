import { useCallback, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { usePopover } from './usePopover';
import { AnchorRect, useSmartAnchor } from './useSmartAnchor';

const EMPTY_ANCHOR: AnchorRect = { top: 0, left: 0, bottom: 0, right: 0 };

/** Hover, context and nested sort menus share one popup owner and dismissal. */
export function useColumnMenu() {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [contextAnchor, setContextAnchor] = useState<AnchorRect | null>(null);
  const [sortAnchor, setSortAnchor] = useState<AnchorRect | null>(null);
  const reset = useCallback(() => {
    setContextAnchor(null);
    setSortAnchor(null);
  }, []);
  const popover = usePopover({ hoverDelayMs: 500, onClose: reset });
  const { targetRef, style } = useSmartAnchor({
    anchor: popover.isOpen
      ? contextAnchor ?? triggerRef.current?.getBoundingClientRect() ?? EMPTY_ANCHOR
      : EMPTY_ANCHOR,
    placement: { side: 'bottom', align: contextAnchor ? 'start' : 'end' },
    offset: contextAnchor ? 0 : 6,
  });

  const openContextMenu = (event: MouseEvent<HTMLElement>) => {
    event.preventDefault();
    popover.handleMouseLeave();
    setContextAnchor({
      top: event.clientY, bottom: event.clientY,
      left: event.clientX, right: event.clientX,
    });
    setSortAnchor(null);
    popover.open();
  };

  const handleTriggerClick = () => {
    if (popover.isOpen && contextAnchor) {
      reset();
      popover.open();
      return;
    }
    popover.handleClick();
  };

  return {
    ...popover,
    triggerRef,
    targetRef,
    style,
    isContextMenu: contextAnchor !== null,
    sortAnchor,
    openContextMenu,
    handleTriggerClick,
    openSortMenu: (event: MouseEvent<HTMLElement>) => {
      setSortAnchor(event.currentTarget.getBoundingClientRect());
    },
    // Scrolling the parent changes its item's viewport coordinates. Dismiss
    // only the child; scrolling inside the child itself keeps both open.
    closeSortMenu: () => setSortAnchor(null),
  };
}

export type ColumnMenuController = ReturnType<typeof useColumnMenu>;
