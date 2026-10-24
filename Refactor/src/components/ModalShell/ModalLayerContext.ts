import { createContext } from 'react';

export interface ModalLayerApi {
  registerPortal: (element: HTMLElement) => () => void;
}

export const ModalLayerContext = createContext<ModalLayerApi | null>(null);
