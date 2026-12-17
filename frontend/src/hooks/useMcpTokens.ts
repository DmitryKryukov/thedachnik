import { useLayoutEffect, useState } from 'react';
import type { McpTokenStore, TokenSnapshot } from '../utils/mcpTokenStore';
import { useMotion } from './useMotion';

const initial: TokenSnapshot = { tokens: null, listError: false, revokeError: false };

// При закрытии оставляем последний кадр до конца выезда настроек.
// Первую выборку отдаём синхронно, до отрисовки открытого окна.
export function useMcpTokens(store: McpTokenStore, open: boolean) {
  const { motionEnabled } = useMotion();
  const [view, setView] = useState({ ...initial, animate: false });
  useLayoutEffect(() => {
    if (!open) return;
    let first = true;
    let waiting = false;
    let latest: TokenSnapshot;
    let frame: number | undefined;
    let timer: number | undefined;
    const unsubscribe = store.watch((snapshot) => {
      latest = snapshot;
      if (first) {
        first = false;
        setView({ ...snapshot, animate: false });
        if (snapshot.tokens === null && motionEnabled) {
          waiting = true;
          frame = requestAnimationFrame(() => {
            timer = window.setTimeout(() => {
              waiting = false;
              setView({ ...latest, animate: true });
            }, 500);
          });
        }
      } else if (!waiting) {
        setView({ ...snapshot, animate: motionEnabled });
      }
    });
    return () => {
      unsubscribe();
      if (frame !== undefined) cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [store, open, motionEnabled]);
  return view;
}
