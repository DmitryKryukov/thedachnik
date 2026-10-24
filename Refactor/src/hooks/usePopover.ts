import { useCallback, useEffect, useRef, useState } from 'react';
import { activatePopupOwner, registerPopupOwner } from './popupRegistry';

interface UsePopoverOptions {
  hoverDelayMs?: number;
  leaveDelayMs?: number;
  /** Runs for every dismissal, including opening another popup. */
  onClose?: () => void;
}

const OPEN_ANIMATION_MS = 250;

export function usePopover({
  hoverDelayMs = 500,
  onClose,
}: UsePopoverOptions = {}) {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const openTimerRef = useRef<number | undefined>(undefined);
  const openedAtRef = useRef(0);
  const isOpenRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const clearTimers = useCallback(() => {
    window.clearTimeout(openTimerRef.current);
  }, []);

  const close = useCallback(() => {
    clearTimers();
    isOpenRef.current = false;
    setIsOpen(false);
    onCloseRef.current?.();
  }, [clearTimers]);

  const open = useCallback(() => {
    clearTimers();
    activatePopupOwner(close);
    if (!isOpenRef.current) openedAtRef.current = Date.now();
    isOpenRef.current = true;
    setIsOpen(true);
  }, [clearTimers, close]);

  const toggle = useCallback(() => {
    if (isOpenRef.current) close();
    else open();
  }, [close, open]);

  useEffect(() => registerPopupOwner(close), [close]);

  const handleMouseEnter = useCallback(() => {
    window.clearTimeout(openTimerRef.current);
    openTimerRef.current = window.setTimeout(open, hoverDelayMs);
  }, [open, hoverDelayMs]);

  const handleMouseLeave = useCallback(() => {
    window.clearTimeout(openTimerRef.current);
  }, []);

  const handleClick = useCallback(() => {
    if (Date.now() - openedAtRef.current < OPEN_ANIMATION_MS) return;
    toggle();
  }, [toggle]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        close();
      }
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    const handleScroll = (event: Event) => {
      // A popup may be taller than the viewport. Its own scroll, including a
      // nested menu's scroll, must leave the whole menu family open.
      if (event.target instanceof Node && rootRef.current?.contains(event.target)) return;
      close();
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('scroll', handleScroll, true);
    };
  }, [isOpen, close]);

  useEffect(() => () => clearTimers(), [clearTimers]);

  return {
    isOpen,
    open,
    close,
    toggle,
    handleMouseEnter,
    handleMouseLeave,
    handleClick,
    rootRef,
  };
}
