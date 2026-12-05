import type { RefObject } from 'react';
import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { useIsDesktop } from './useIsDesktop';
import { addModalLayer, addModalPortal, isTopModal, type ModalLayer } from '../components/ModalShell/modalLayers';

interface UseModalFocusOptions {
  open: boolean;
  wrapperRef: RefObject<HTMLElement>;
  onEscape: () => void;
  firstFieldRef?: RefObject<HTMLElement>;
}

/** One focus scope per visible dialog, including any explicitly registered portals. */
export function useModalFocus({ open, wrapperRef, onEscape, firstFieldRef }: UseModalFocusOptions) {
  const isDesktop = useIsDesktop();
  const escapeRef = useRef(onEscape);
  escapeRef.current = onEscape;
  const layerRef = useRef<ModalLayer | null>(null);

  useLayoutEffect(() => {
    const root = wrapperRef.current;
    if (!root) return;
    root.inert = !open;
    if (!open) return;
    const layer: ModalLayer = {
      root, portals: new Set(), onEscape: () => escapeRef.current(),
      previousFocus: document.activeElement instanceof HTMLElement ? document.activeElement : null,
    };
    layerRef.current = layer;
    const remove = addModalLayer(layer);
    const timer = requestAnimationFrame(() => {
      if (!isTopModal(root)) return;
      const first = firstFieldRef?.current ?? root.querySelector<HTMLElement>(
        'input:not(:disabled), textarea:not(:disabled), [contenteditable="true"], button:not(:disabled), a[href]',
      );
      // Mobile focuses the dialog itself without opening the virtual keyboard.
      (isDesktop ? first ?? root : root).focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(timer);
      layerRef.current = null;
      remove();
      root.inert = true;
    };
  }, [open, wrapperRef, firstFieldRef]);

  const registerPortal = useCallback((element: HTMLElement) => {
    const layer = layerRef.current;
    return layer ? addModalPortal(layer, element) : () => {};
  }, []);
  return useMemo(() => ({ registerPortal }), [registerPortal]);
}
