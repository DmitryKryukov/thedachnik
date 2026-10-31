import {
  ReactNode,
  useCallback,
  useMemo,
  useRef,
  useState,
} from 'react';
import toast, { Toaster } from 'react-hot-toast';
import { ToastContext, ToastApi, ToastOptions, ToastKind } from './ToastContext';
import { ToastCard } from './ToastCard';

import { loadNotificationsEnabled, saveNotificationsEnabled } from '../../utils/settingsStorage';

const EXIT_MS = 300;
const AUTO_DISMISS_MS = 4000;

/** Метаданные, которых нет в публичном типе Toast (там только message/visible). */
interface ToastMeta {
  kind: ToastKind;
  message: string;
  detail?: string;
  count?: number;
  rotate: number;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [notificationsEnabled, setEnabled] = useState(loadNotificationsEnabled);
  const enabledRef = useRef(notificationsEnabled);
  const metaRef = useRef<Map<string, ToastMeta>>(new Map());

  const dropMeta = useCallback((id: string) => {
    window.setTimeout(() => metaRef.current.delete(id), EXIT_MS + 100);
  }, []);

  const dismissToast = useCallback(
    (id: string) => {
      toast.dismiss(id);
      dropMeta(id);
    },
    [dropMeta],
  );

  const setNotificationsEnabled = useCallback((enabled: boolean) => {
    enabledRef.current = enabled;
    setEnabled(enabled);
    saveNotificationsEnabled(enabled);
    if (!enabled) {
      toast.removeAll();
      metaRef.current.clear();
    }
  }, []);

  const showToast = useCallback(
    (message: string, options?: ToastOptions) => {
      if (!enabledRef.current) return;
      const id = toast(message, { duration: AUTO_DISMISS_MS, removeDelay: EXIT_MS });
      metaRef.current.set(id, {
        kind: options?.kind ?? 'info',
        message,
        detail: options?.detail,
        count: options?.count,
        rotate: Math.random() * 10 - 5,
      });
      window.setTimeout(() => metaRef.current.delete(id), AUTO_DISMISS_MS + EXIT_MS + 200);
    },
    [],
  );

  const api = useMemo<ToastApi>(
    () => ({ showToast, dismissToast, notificationsEnabled, setNotificationsEnabled }),
    [showToast, dismissToast, notificationsEnabled, setNotificationsEnabled],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <Toaster
        position="bottom-right"
        reverseOrder={false}
        gutter={4}
        containerStyle={{ top: 24, left: 24, right: 24, bottom: 24 }}
        toastOptions={{ duration: AUTO_DISMISS_MS, removeDelay: EXIT_MS }}
      >
        {(t) => {
          const meta = metaRef.current.get(t.id);
          if (!meta) return <></>;
          return (
            <div className="toast-slot">
              <ToastCard
                kind={meta.kind}
                message={meta.message}
                detail={meta.detail}
                count={meta.count}
                rotate={meta.rotate}
                leaving={!t.visible}
                onClose={() => dismissToast(t.id)}
                onDismiss={() => dismissToast(t.id)}
              />
            </div>
          );
        }}
      </Toaster>
    </ToastContext.Provider>
  );
}