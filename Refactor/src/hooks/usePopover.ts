import { useCallback, useEffect, useRef, useState } from 'react';

interface UsePopoverOptions {
  hoverDelayMs?: number;
  leaveDelayMs?: number;
}

const OPEN_ANIMATION_MS = 250;

const popovers = new Set<() => void>();

export function usePopover({
  hoverDelayMs = 500,
}: UsePopoverOptions = {}) {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const openTimerRef = useRef<number | undefined>(undefined);
  const openedAtRef = useRef(0);
  const prevOpenRef = useRef(false);

  const clearTimers = useCallback(() => {
    window.clearTimeout(openTimerRef.current);
  }, []);

  const open = useCallback(() => {
    clearTimers();
    setIsOpen(true);
  }, [clearTimers]);

  const close = useCallback(() => {
    clearTimers();
    setIsOpen(false);
  }, [clearTimers]);

  const closeSelf = useCallback(() => setIsOpen(false), []);

  const toggle = useCallback(() => {
    clearTimers();
    setIsOpen((prev) => !prev);
  }, [clearTimers]);

  useEffect(() => {
    if (isOpen && !prevOpenRef.current) {
      openedAtRef.current = Date.now();
    }
    prevOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    popovers.add(closeSelf);
    return () => {
      popovers.delete(closeSelf);
    };
  }, [closeSelf]);

  useEffect(() => {
    if (!isOpen) return;
    popovers.forEach((closeOther) => {
      if (closeOther !== closeSelf) closeOther();
    });
  }, [isOpen, closeSelf]);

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
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    const handleScroll = () => setIsOpen(false);
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('scroll', handleScroll, true);
    };
  }, [isOpen]);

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