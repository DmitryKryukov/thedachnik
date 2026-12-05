import { createContext, useContext } from 'react';

export interface MotionApi {
  // true — анимации включены; false — редьюс-моушн (всё мгновенно).
  motionEnabled: boolean;
  setMotionEnabled: (value: boolean) => void;
}

export const MotionContext = createContext<MotionApi | null>(null);

export function useMotion(): MotionApi {
  const api = useContext(MotionContext);
  if (!api) {
    throw new Error('useMotion должен вызываться внутри <MotionProvider>');
  }
  return api;
}
