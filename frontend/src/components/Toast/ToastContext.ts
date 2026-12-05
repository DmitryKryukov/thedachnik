import { createContext, useContext } from 'react';

/** Семантика тоста: по ней подбирается иконка и (для ошибок) красный фон. */
export type ToastKind =
  | 'created'
  | 'saved'
  | 'duplicated'
  | 'archived'
  | 'copied'
  | 'pasted'
  | 'moved'
  | 'merged'
  | 'cut'
  | 'stripped'
  | 'error'
  | 'imported'
  | 'shortcut'
  | 'info'
  | 'undo'
  | 'redo';

export interface ToastOptions {
  kind?: ToastKind;
  /** Вторая строка (подробность) тоста. */
  detail?: string;
  /** Число для пилюли-счётчика (вырезано/скопировано/вставлено). */
  count?: number;
}

export interface ToastApi {
  notificationsEnabled: boolean;
  setNotificationsEnabled: (enabled: boolean) => void;
  showToast: (message: string, options?: ToastOptions) => void;
  dismissToast: (id: string) => void;
}

export const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) {
    throw new Error('useToast должен вызываться внутри <ToastProvider>');
  }
  return api;
}