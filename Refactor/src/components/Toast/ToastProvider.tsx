import {
  ReactNode,
  useCallback,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ToastContext, ToastApi, ToastItemData, ToastOptions } from './ToastContext';
import { ToastCard } from './ToastCard';

import { loadNotificationsEnabled, saveNotificationsEnabled } from '../../utils/settingsStorage';

const EXIT_MS = 300;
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
    (message: string, options?: ToastOptions) => {
      if (!enabledRef.current) return;
      const id = idRef.current++;
      setToasts((prev) => [
        ...prev,
        {
          id,
          message,
          kind: options?.kind ?? 'info',
          detail: options?.detail,
          count: options?.count,
          rotate: Math.random() * 10 - 5,
          leaving: false,
        },
      ]);
      window.setTimeout(() => dismissToast(id), AUTO_DISMISS_MS);
    },
    [dismissToast],
  );

  const api = useMemo<ToastApi>(
    () => ({ showToast, dismissToast, notificationsEnabled, setNotificationsEnabled }),
    [showToast, dismissToast, notificationsEnabled, setNotificationsEnabled],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toast-container">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`toast-slot${toast.leaving ? ' toast-slot--leaving' : ''}`}
          >
            <ToastCard
              kind={toast.kind}
              message={toast.message}
              detail={toast.detail}
              count={toast.count}
              rotate={toast.rotate}
              leaving={toast.leaving}
              onClose={() => dismissToast(toast.id)}
              onDismiss={() => dismissToast(toast.id)}
            />
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}