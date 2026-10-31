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

export interface ToastItemData {
  id: number;
  message: string;
  kind: ToastKind;
  /** Вторая строка (подробность) — как у ошибок «Не удалось импортировать доску». */
  detail?: string;
  /** Число в пилюле «Задачи вырезаны: N» (у счётчиков буфера обмена). */
  count?: number;
  /** Стартовый угол поворота (градусы) для анимации появления. */
  rotate: number;
  leaving: boolean;
}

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
  dismissToast: (id: number) => void;
}

export const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) {
    throw new Error('useToast должен вызываться внутри <ToastProvider>');
  }
  return api;
}