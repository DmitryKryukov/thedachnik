import { createContext, useContext } from 'react';

export interface HotkeysApi {
  hotkeysEnabled: boolean;
  setHotkeysEnabled: (value: boolean) => void;
}

export const HotkeysContext = createContext<HotkeysApi | null>(null);

export function useHotkeys(): HotkeysApi {
  const api = useContext(HotkeysContext);
  if (!api) {
    throw new Error('useHotkeys должен вызываться внутри <HotkeysProvider>');
  }
  return api;
}
