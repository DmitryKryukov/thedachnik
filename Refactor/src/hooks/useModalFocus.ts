import type { RefObject } from 'react';
import { useEffect, useRef } from 'react';
import { useIsDesktop } from './useIsDesktop';

interface UseModalFocusOptions {
  open: boolean;
  onClose: () => void;
  // Закрытие по Escape, если отличается от обычного закрытия (например, для
  // задачи — отбросить правки вместо «сохранить при закрытии»).
  onEscape?: () => void;
  firstFieldRef: RefObject<HTMLElement>;
}

export function useModalFocus({
  open,
  onClose,
  onEscape,
  firstFieldRef,
}: UseModalFocusOptions) {
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const isDesktop = useIsDesktop();

  useEffect(() => {
    if (open) {
      previousFocusRef.current = document.activeElement as HTMLElement;
    } else if (previousFocusRef.current) {
      previousFocusRef.current.focus?.();
      previousFocusRef.current = null;
    }
  }, [open]);

  useEffect(() => {
    if (!open || !isDesktop) return;
    const focusTimer = requestAnimationFrame(() => {
      firstFieldRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(focusTimer);
  }, [open, isDesktop, firstFieldRef]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === 'Escape') {
        (onEscape ?? onClose)();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose, onEscape]);
}
