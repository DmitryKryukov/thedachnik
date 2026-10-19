import { ReactNode, useCallback, useMemo, useState } from 'react';
import { HotkeysContext, HotkeysApi } from './useHotkeys';
import { loadHotkeysEnabled, saveHotkeysEnabled } from '../utils/settingsStorage';

export function HotkeysProvider({ children }: { children: ReactNode }) {
  const [hotkeysEnabled, setHotkeysEnabledState] = useState<boolean>(() =>
    loadHotkeysEnabled(),
  );

  const setHotkeysEnabled = useCallback((value: boolean) => {
    setHotkeysEnabledState(value);
    saveHotkeysEnabled(value);
  }, []);

  const api = useMemo<HotkeysApi>(
    () => ({ hotkeysEnabled, setHotkeysEnabled }),
    [hotkeysEnabled, setHotkeysEnabled],
  );

  return (
    <HotkeysContext.Provider value={api}>
      {children}
    </HotkeysContext.Provider>
  );
}
