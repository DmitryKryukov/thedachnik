import {
  ReactNode,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ToastContext, ToastApi, ToastItemData } from './ToastContext';

import { loadNotificationsEnabled, saveNotificationsEnabled } from '../../utils/settingsStorage';

const EXIT_MS = 200;
const AUTO_DISMISS_MS = 4000;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItemData[]>([]);
  const [notificationsEnabled, setEnabled] = useState(loadNotificationsEnabled);
  const enabledRef = useRef(notificationsEnabled);
  const setNotificationsEnabled = useCallback((enabled: boolean) => {
    enabledRef.current = enabled;
    setEnabled(enabled);
    saveNotificationsEnabled(enabled);
    if (!enabled) setToasts([]);
  }, []);
  const listRef = useRef<HTMLDivElement>(null);
  const prevRectsRef = useRef<Map<number, DOMRect>>(new Map());
  const firstRenderRef = useRef(true);
  const idRef = useRef(0);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) =>
      prev.map((toast) => (toast.id === id ? { ...toast, leaving: true } : toast)),
    );
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((toast) => toast.id !== id));
    }, EXIT_MS);
  }, []);

  const showToast = useCallback(
    (message: string) => {
      if (!enabledRef.current) return;
      const id = idRef.current++;
      setToasts((prev) => [...prev, { id, message, leaving: false }]);
      window.setTimeout(() => dismissToast(id), AUTO_DISMISS_MS);
    },
    [dismissToast],
  );

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;

    if (firstRenderRef.current) {
      firstRenderRef.current = false;
      prevRectsRef.current = new Map(
        Array.from(list.querySelectorAll<HTMLElement>('[data-toast-id]')).map(
          (el) => [Number(el.dataset.toastId), el.getBoundingClientRect()],
        ),
      );
      return;
    }

    const prev = prevRectsRef.current;
    const items = Array.from(list.querySelectorAll<HTMLElement>('[data-toast-id]'));
    const current = new Map<number, DOMRect>();
    const toAnimate: HTMLElement[] = [];

    for (const el of items) {
      const id = Number(el.dataset.toastId);
      const rect = el.getBoundingClientRect();
      current.set(id, rect);
      if (el.classList.contains('toast--leaving')) continue;

      const prevRect = prev.get(id);
      if (prevRect === undefined) {
        el.style.transition = 'none';
        el.style.opacity = '0';
        el.style.transform = 'translateY(120%)';
        toAnimate.push(el);
      } else if (prevRect.top !== rect.top || prevRect.left !== rect.left) {
        const dx = prevRect.left - rect.left;
        const dy = prevRect.top - rect.top;
        el.style.transition = 'none';
        el.style.transform = `translate(${dx}px, ${dy}px)`;
        toAnimate.push(el);
      }
    }

    prevRectsRef.current = current;

    if (toAnimate.length === 0) return;

    requestAnimationFrame(() => {
      for (const el of toAnimate) {
        el.style.transition = '';
        el.style.opacity = '';
        el.style.transform = '';
      }
    });
  }, [toasts]);

  const api = useMemo<ToastApi>(
    () => ({ showToast, dismissToast, notificationsEnabled, setNotificationsEnabled }),
    [showToast, dismissToast, notificationsEnabled, setNotificationsEnabled],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toast-container" ref={listRef}>
        {toasts.map((toast) => (
          <div
            key={toast.id}
            data-toast-id={toast.id}
            className={`toast${toast.leaving ? ' toast--leaving' : ''}`}
            role="status"
            onClick={() => dismissToast(toast.id)}
          >
            {toast.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}