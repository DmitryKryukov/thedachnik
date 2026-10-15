import { useCallback, useEffect, useRef, useState } from 'react';

interface UsePopoverOptions {
  hoverDelayMs?: number;
  leaveDelayMs?: number;
}

const OPEN_ANIMATION_MS = 250;

export function usePopover({
  hoverDelayMs = 500,
  leaveDelayMs = 150,
}: UsePopoverOptions = {}) {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const openTimerRef = useRef<number | undefined>(undefined);
  const closeTimerRef = useRef<number | undefined>(undefined);
  const openedAtRef = useRef(0);
  const prevOpenRef = useRef(false);

  const clearTimers = useCallback(() => {
    window.clearTimeout(openTimerRef.current);
    window.clearTimeout(closeTimerRef.current);
  }, []);

  const open = useCallback(() => {
    clearTimers();
    setIsOpen(true);
  }, [clearTimers]);

  const close = useCallback(() => {
    clearTimers();
    setIsOpen(false);
  }, [clearTimers]);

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

  const handleMouseEnter = useCallback(() => {
    window.clearTimeout(closeTimerRef.current);
    openTimerRef.current = window.setTimeout(open, hoverDelayMs);
  }, [open, hoverDelayMs]);

  const handleMouseLeave = useCallback(() => {
    window.clearTimeout(openTimerRef.current);
    closeTimerRef.current = window.setTimeout(close, leaveDelayMs);
  }, [close, leaveDelayMs]);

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