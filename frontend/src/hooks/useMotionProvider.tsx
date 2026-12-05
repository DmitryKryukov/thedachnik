import { ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { MotionContext, MotionApi } from './useMotion';
import { loadMotionEnabled, saveMotionEnabled } from '../utils/settingsStorage';

export function MotionProvider({ children }: { children: ReactNode }) {
  const [motionEnabled, setMotionEnabledState] = useState<boolean>(() =>
    loadMotionEnabled(),
  );

  const setMotionEnabled = useCallback((value: boolean) => {
    setMotionEnabledState(value);
    saveMotionEnabled(value);
  }, []);

  // Редьюс-моушн применяется через атрибут data-reduce-motion на <html>:
  // глобальные CSS-правила (см. _motion.scss) делают переходы и keyframes
  // мгновенными.
  useEffect(() => {
    const root = document.documentElement;
    if (motionEnabled) {
      root.removeAttribute('data-reduce-motion');
    } else {
      root.setAttribute('data-reduce-motion', '');
    }
  }, [motionEnabled]);

  const api = useMemo<MotionApi>(
    () => ({ motionEnabled, setMotionEnabled }),
    [motionEnabled, setMotionEnabled],
  );

  return (
    <MotionContext.Provider value={api}>
      {children}
    </MotionContext.Provider>
  );
}
