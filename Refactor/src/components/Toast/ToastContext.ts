import { createContext, useContext } from 'react';

export interface ToastItemData {
  id: number;
  message: string;
  leaving: boolean;
}

export interface ToastApi {
  notificationsEnabled: boolean;
  setNotificationsEnabled: (enabled: boolean) => void;
  showToast: (message: string) => void;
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